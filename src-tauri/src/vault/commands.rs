use std::path::PathBuf;

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

use super::error::{VaultError, VaultErrorCode};
use super::files::{self, NoteContent, VaultEntry};
use super::paths::{resolve, vault_root};
use super::watch;
use crate::settings;

fn root(app: &AppHandle) -> Result<PathBuf, VaultError> {
    vault_root(settings::current(app).vault_path.as_deref())
}

/// Liste la vault et (re)lance sa surveillance ; l'arrête si la vault est introuvable.
#[tauri::command]
pub fn vault_list(app: AppHandle) -> Result<Vec<VaultEntry>, VaultError> {
    match root(&app) {
        Ok(r) => {
            watch::ensure(&app, &r);
            files::list(&r)
        }
        Err(e) => {
            watch::stop(&app);
            Err(e)
        }
    }
}

#[tauri::command]
pub fn vault_read(app: AppHandle, path: String) -> Result<NoteContent, VaultError> {
    files::read(&root(&app)?, &path)
}

#[tauri::command]
pub fn vault_write(
    app: AppHandle,
    path: String,
    text: String,
    expected_hash: String,
    crlf: bool,
    bom: bool,
) -> Result<String, VaultError> {
    files::write(&root(&app)?, &path, &text, &expected_hash, crlf, bom)
}

#[tauri::command]
pub fn vault_create_note(
    app: AppHandle,
    path: String,
    text: String,
) -> Result<NoteContent, VaultError> {
    files::create_note(&root(&app)?, &path, &text)
}

#[tauri::command]
pub fn vault_create_dir(app: AppHandle, path: String) -> Result<(), VaultError> {
    files::create_dir(&root(&app)?, &path)
}

#[tauri::command]
pub fn vault_trash(app: AppHandle, path: String) -> Result<(), VaultError> {
    files::trash(&root(&app)?, &path)
}

#[tauri::command]
pub fn vault_append_inbox(app: AppHandle, line: String) -> Result<(), VaultError> {
    files::append_inbox(&root(&app)?, &line)
}

/// Ouvre une pièce jointe de la vault avec l'application du système.
#[tauri::command]
pub fn vault_open(app: AppHandle, path: String) -> Result<(), VaultError> {
    let abs = resolve(&root(&app)?, &path)?;
    if !abs.exists() {
        return Err(VaultError::new(
            VaultErrorCode::NotFound,
            "Fichier introuvable",
        ));
    }
    app.opener()
        .open_path(abs.to_string_lossy(), None::<&str>)
        .map_err(|e| VaultError::new(VaultErrorCode::Io, format!("Ouverture impossible : {e}")))
}
