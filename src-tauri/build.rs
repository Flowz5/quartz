fn main() {
    // Identifiants OAuth Google lus dans ../.env.local (ignoré par git) et transmis au
    // compilateur pour `option_env!`. Seules les clés QUARTZ_* sont lues ; les VITE_* sont
    // pour le front.
    let env_file = std::path::Path::new("../.env.local");
    println!("cargo:rerun-if-changed=../.env.local");
    if let Ok(iter) = dotenvy::from_path_iter(env_file) {
        for (key, value) in iter.flatten() {
            if key.starts_with("QUARTZ_") {
                println!("cargo:rustc-env={key}={value}");
            }
        }
    }
    tauri_build::build()
}
