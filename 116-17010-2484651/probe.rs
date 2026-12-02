include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

fn options(excluded: Option<&InternedPath>) -> FsWatcherIgnored {
    match excluded {
        None => FsWatcherIgnored::None,
        Some(path) => {
            let name = path.to_string_lossy().into_owned();
            FsWatcherIgnored::Function(Arc::new(move |candidate| {
                let skip = candidate == name;
                Box::pin(async move { skip })
            }))
        }
    }
}

/* MODE */

fn contains_dir(state: &State, dir: &InternedPath) -> bool {
    let (_, dirs) = state.collect_time_info_entries();
    dirs.iter().any(|(name, _)| name == &dir.to_string_lossy())
}

async fn observe(ignore: bool) -> String {
    let temp = tempfile::tempdir().unwrap();
    let root = InternedPath::from(temp.path());
    let cache = InternedPath::from(root.join("cache"));
    let templates = InternedPath::from(cache.join("templates"));
    std::fs::create_dir_all(templates.as_path()).unwrap();
    std::fs::write(templates.join("page.html"), b"hello").unwrap();
    let excluded = ignore.then_some(&cache);
    let dirs = vec![root.clone(), templates.clone()];
    let paths = paths::PathManager::new(options(excluded));
    paths.update_with_start_time(Default::default(), (dirs.clone(), vec![]), Default::default(), SystemTime::now()).await.unwrap();
    paths.scan_contexts(SystemTime::now()).await;
    let state = bind(paths, dirs, excluded).await;
    assert!(contains_dir(&state, &templates));
    let before = contains_dir(&state, &cache);
    update(&state, vec![templates]).await;
    assert!(contains_dir(&state, &root));
    let after = contains_dir(&state, &cache);
    let nested = monitors_intermediate(&state, &cache);
    update(&state, vec![]).await;
    let idle = contains_dir(&state, &cache);
    format!(r#"{{"before":{before},"after":{after},"nested":{nested},"idle":{idle}}}"#)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let ordinary = observe(false).await;
    let excluded = observe(true).await;
    println!(r#"{{"ordinary":{ordinary},"excluded":{excluded}}}"#);
}
