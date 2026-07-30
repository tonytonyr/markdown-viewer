// mdv backend: filesystem commands for the Markdown viewer.
//
// Commands:
//   open_folder(path)  -> TreeNode (recursive directory tree, directories only expanded one level lazily)
//   read_file(path)    -> String
//   write_file(path, content) -> ()
//
// Markdown/text files are detected by extension; everything else is still listed
// but the frontend chooses whether to render it.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "lowercase")]
pub enum NodeKind {
    Dir,
    File,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct TreeNode {
    pub name: String,
    pub path: String,
    pub kind: NodeKind,
    pub children: Vec<TreeNode>,
    /// True when this directory's children were NOT listed because the
    /// recursion depth cap was hit; the frontend expands it on demand.
    #[serde(default)]
    pub capped: bool,
}

/// Read a directory into a tree. Directories are expanded recursively (bounded
/// to keep the UI responsive for large trees). Files are listed as leaves.
/// Hidden entries (starting with `.`) are skipped.
fn build_tree(path: &Path, depth: u32) -> TreeNode {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string());

    let is_dir = path.is_dir();
    let kind = if is_dir { NodeKind::Dir } else { NodeKind::File };

    let mut children = Vec::new();
    if is_dir {
        if let Ok(entries) = fs::read_dir(path) {
            let mut dirs: Vec<PathBuf> = Vec::new();
            let mut files: Vec<PathBuf> = Vec::new();
            for entry in entries.flatten() {
                let p = entry.path();
                let fname = p.file_name().map(|n| n.to_string_lossy().to_string());
                let hidden = fname.as_deref().map(|s| s.starts_with('.')).unwrap_or(false);
                if hidden {
                    continue;
                }
                if p.is_dir() {
                    dirs.push(p);
                } else {
                    files.push(p);
                }
            }
            // Case-insensitive sort so "apple.md" doesn't come after "Zebra.md".
            let lower_name = |p: &PathBuf| {
                p.file_name()
                    .map(|n| n.to_string_lossy().to_lowercase())
                    .unwrap_or_default()
            };
            dirs.sort_by_key(|p| lower_name(p));
            files.sort_by_key(|p| lower_name(p));

            // Directories first, then files. Cap recursion depth to avoid huge
            // initial loads; deeper levels can be expanded on demand later.
            const MAX_DEPTH: u32 = 4;
            for d in dirs {
                let child = if depth < MAX_DEPTH {
                    build_tree(&d, depth + 1)
                } else {
                    TreeNode {
                        name: d
                            .file_name()
                            .map(|n| n.to_string_lossy().to_string())
                            .unwrap_or_default(),
                        path: d.to_string_lossy().to_string(),
                        kind: NodeKind::Dir,
                        children: Vec::new(),
                        capped: true,
                    }
                };
                children.push(child);
            }
            for f in files {
                children.push(TreeNode {
                    name: f
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default(),
                    path: f.to_string_lossy().to_string(),
                    kind: NodeKind::File,
                    children: Vec::new(),
                    capped: false,
                });
            }
        }
    }

    TreeNode {
        name,
        path: path.to_string_lossy().to_string(),
        kind,
        children,
        capped: false,
    }
}

#[tauri::command]
fn open_folder(path: String) -> Result<TreeNode, String> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Err(format!("Not a directory: {}", path));
    }
    Ok(build_tree(&p, 0))
}

/// Expand a directory that was previously returned unexpanded (depth cap).
/// Returns a fresh subtree rooted at `path`, itself depth-capped, so very deep
/// hierarchies expand one "chunk" at a time.
#[tauri::command]
fn expand_dir(path: String) -> Result<TreeNode, String> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Err(format!("Not a directory: {}", path));
    }
    Ok(build_tree(&p, 0))
}

#[tauri::command]
fn read_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("Failed to read {}: {}", path, e))
}

#[derive(Serialize, Clone)]
pub struct SearchHit {
    pub path: String,
    pub line: u32,
    pub text: String,
}

const SEARCH_MAX_HITS: usize = 500;
const SEARCH_MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;

fn searchable(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => matches!(
            ext.to_ascii_lowercase().as_str(),
            "md" | "markdown" | "txt" | "text" | "log"
        ),
        None => false,
    }
}

fn search_walk(dir: &Path, needle: &str, hits: &mut Vec<SearchHit>) {
    if hits.len() >= SEARCH_MAX_HITS {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        if hits.len() >= SEARCH_MAX_HITS {
            return;
        }
        let p = entry.path();
        let hidden = p
            .file_name()
            .map(|n| n.to_string_lossy().starts_with('.'))
            .unwrap_or(false);
        if hidden {
            continue;
        }
        if p.is_dir() {
            search_walk(&p, needle, hits);
        } else if searchable(&p) {
            let small = entry
                .metadata()
                .map(|m| m.len() <= SEARCH_MAX_FILE_BYTES)
                .unwrap_or(false);
            if !small {
                continue;
            }
            let Ok(content) = fs::read_to_string(&p) else { continue };
            for (i, line) in content.lines().enumerate() {
                if line.to_lowercase().contains(needle) {
                    // trim long lines around nothing in particular; the UI
                    // highlights the match itself
                    let text: String = line.trim().chars().take(240).collect();
                    hits.push(SearchHit {
                        path: p.to_string_lossy().to_string(),
                        line: (i + 1) as u32,
                        text,
                    });
                    if hits.len() >= SEARCH_MAX_HITS {
                        return;
                    }
                }
            }
        }
    }
}

/// Case-insensitive substring search across markdown/text files under `root`.
/// Capped at SEARCH_MAX_HITS results and SEARCH_MAX_FILE_BYTES per file.
#[tauri::command]
fn search_files(root: String, query: String) -> Result<Vec<SearchHit>, String> {
    let p = PathBuf::from(&root);
    if !p.is_dir() {
        return Err(format!("Not a directory: {}", root));
    }
    let needle = query.to_lowercase();
    if needle.trim().is_empty() {
        return Ok(Vec::new());
    }
    let mut hits = Vec::new();
    search_walk(&p, &needle, &mut hits);
    Ok(hits)
}

#[tauri::command]
fn write_file(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|e| format!("Failed to write {}: {}", path, e))
}

/// Returns the path passed on the command line at launch (file or directory),
/// or null if none. The frontend polls this once on mount so there is no
/// race with event-listener registration.
#[tauri::command]
fn get_initial_target(state: tauri::State<Mutex<Option<String>>>) -> Option<String> {
    state.lock().ok().and_then(|opt| opt.clone())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Capture the launch argument (a file or directory path) so the frontend
    // can open it directly instead of showing an empty window.
    let initial: Mutex<Option<String>> = Mutex::new(None);
    {
        let args: Vec<String> = std::env::args().collect();
        if let Some(target) = args.iter().skip(1).find(|a| !a.starts_with('-')) {
            let path = PathBuf::from(target);
            if path.exists() {
                let abs = path.canonicalize().unwrap_or(path);
                // Strip the Windows extended-path prefix so paths stay
                // consistent with the tree node paths returned by open_folder.
                let s = abs.to_string_lossy().to_string();
                let cleaned = if s.len() >= 4 && s.as_bytes()[..4] == [b'\\', b'\\', b'?', b'\\'] {
                    s[4..].to_string()
                } else {
                    s
                };
                if let Ok(mut guard) = initial.lock() {
                    *guard = Some(cleaned);
                }
            }
        }
    }

    tauri::Builder::default()
        .manage(initial)
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            open_folder,
            expand_dir,
            read_file,
            write_file,
            search_files,
            get_initial_target
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}