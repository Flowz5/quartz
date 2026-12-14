//! Vault Obsidian : seul Rust touche aux fichiers ; le front ne manipule que des chemins
//! relatifs à la vault.

// Retiré en tâche 3, quand les commandes utilisent le module.
#![allow(dead_code)]

pub mod error;
pub mod files;
pub mod paths;
