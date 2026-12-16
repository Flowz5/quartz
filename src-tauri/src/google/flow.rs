//! Boucle locale : attend le retour du navigateur sur 127.0.0.1 après le consentement Google.

use std::io::{BufRead, BufReader, ErrorKind, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use super::oauth::{Callback, GoogleError, GoogleErrorCode, parse_callback};

const POLL: Duration = Duration::from_millis(100);

/// Attend la redirection de Google. Les requêtes sur un autre chemin (favicon…) reçoivent
/// une réponse vide et l'attente continue. S'arrête sur annulation ou à `deadline`.
pub fn wait_for_code(
    listener: &TcpListener,
    state: &str,
    cancel: &AtomicBool,
    deadline: Instant,
) -> Result<String, GoogleError> {
    listener
        .set_nonblocking(true)
        .map_err(|e| GoogleError::new(GoogleErrorCode::Other, e.to_string()))?;
    loop {
        if cancel.load(Ordering::SeqCst) {
            return Err(GoogleError::new(
                GoogleErrorCode::Cancelled,
                "Connexion Google annulée",
            ));
        }
        if Instant::now() >= deadline {
            return Err(GoogleError::new(
                GoogleErrorCode::Timeout,
                "Délai dépassé : la connexion Google n'a pas abouti",
            ));
        }
        match listener.accept() {
            Ok((stream, _)) => {
                if let Some(result) = handle(stream, state) {
                    return result;
                }
            }
            Err(e) if e.kind() == ErrorKind::WouldBlock => std::thread::sleep(POLL),
            Err(_) => std::thread::sleep(POLL),
        }
    }
}

/// Traite une connexion. `None` : requête à ignorer, on continue d'attendre.
fn handle(stream: TcpStream, state: &str) -> Option<Result<String, GoogleError>> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let mut reader = BufReader::new(&stream);
    let mut first = String::new();
    reader.read_line(&mut first).ok()?;
    // Lit le reste des en-têtes pour fermer proprement la connexion.
    let mut line = String::new();
    while reader.read_line(&mut line).is_ok_and(|n| n > 0) && line.trim_end() != "" {
        line.clear();
    }
    let outcome = parse_callback(first.trim_end(), state);
    let mut out = &stream;
    match outcome {
        Ok(Callback::Ignore) => {
            let _ = out.write_all(
                b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            );
            None
        }
        Ok(Callback::Code(code)) => {
            respond(
                out,
                "Connexion réussie. Vous pouvez fermer cet onglet et revenir à Quartz.",
            );
            Some(Ok(code))
        }
        Err(e) => {
            respond(out, &e.message);
            Some(Err(e))
        }
    }
}

fn respond(mut out: &TcpStream, message: &str) {
    let body = format!(
        "<!doctype html><html lang=\"fr\"><head><meta charset=\"utf-8\"><title>Quartz</title></head>\
<body style=\"margin:0;height:100vh;display:flex;align-items:center;justify-content:center;\
background:#16151A;color:#ECE9F1;font-family:system-ui,sans-serif\">\
<p style=\"padding:24px 32px;border:1px solid #3A3642;border-radius:10px;background:#1F1D24\">{}</p>\
</body></html>",
        escape(message)
    );
    let _ = write!(
        out,
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
}

fn escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::google::oauth::GoogleErrorCode;
    use std::io::{Read, Write};
    use std::net::TcpStream;
    use std::sync::Arc;
    use std::sync::atomic::Ordering;
    use std::time::Duration;

    fn listener() -> (TcpListener, u16) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        (l, port)
    }

    /// Envoie une requête GET et renvoie la réponse complète.
    fn get(port: u16, target: &str) -> String {
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(s, "GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out
    }

    fn later(d: u64) -> Instant {
        Instant::now() + Duration::from_millis(d)
    }

    #[test]
    fn recoit_le_code_apres_un_favicon() {
        let (l, port) = listener();
        let client = std::thread::spawn(move || {
            let fav = get(port, "/favicon.ico");
            let ok = get(port, "/?state=st&code=c");
            (fav, ok)
        });
        let cancel = AtomicBool::new(false);
        assert_eq!(
            wait_for_code(&l, "st", &cancel, later(5000)),
            Ok("c".into())
        );
        let (fav, ok) = client.join().unwrap();
        assert!(fav.starts_with("HTTP/1.1 "));
        assert!(ok.starts_with("HTTP/1.1 200"));
        assert!(ok.contains("Connexion réussie"));
    }

    #[test]
    fn annulation() {
        let (l, _) = listener();
        let cancel = Arc::new(AtomicBool::new(false));
        let c = cancel.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(100));
            c.store(true, Ordering::SeqCst);
        });
        let start = Instant::now();
        let err = wait_for_code(&l, "st", &cancel, later(5000)).unwrap_err();
        assert_eq!(err.code, GoogleErrorCode::Cancelled);
        assert!(start.elapsed() < Duration::from_secs(1));
    }

    #[test]
    fn delai_depasse() {
        let (l, _) = listener();
        let cancel = AtomicBool::new(false);
        let err = wait_for_code(&l, "st", &cancel, later(200)).unwrap_err();
        assert_eq!(err.code, GoogleErrorCode::Timeout);
    }

    #[test]
    fn refus_renvoie_denied_et_une_page() {
        let (l, port) = listener();
        let client = std::thread::spawn(move || get(port, "/?error=access_denied&state=st"));
        let cancel = AtomicBool::new(false);
        let err = wait_for_code(&l, "st", &cancel, later(5000)).unwrap_err();
        assert_eq!(err.code, GoogleErrorCode::Denied);
        let page = client.join().unwrap();
        assert!(page.starts_with("HTTP/1.1 200"));
        assert!(page.contains("Connexion Google refusée"));
    }
}
