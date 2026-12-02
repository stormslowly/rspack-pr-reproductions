type State = subscriptions::SubscriptionState;

async fn update(state: &State, files: Diff, contexts: Diff, missing: Diff) {
    state.reset();
    state.update_with_start_time(files, contexts, missing, SystemTime::now(), true).await.unwrap();
}

fn manager(state: &State) -> &watcher_manager::WatcherManager { &state.manager }

async fn scan_link(state: &State, link: &InternedPath) {
    // With followSymlinks disabled, a context records the link itself.
    let mtime = fs::symlink_metadata(link.as_path()).unwrap().modified().unwrap();
    manager(state).record_context_file(link, Some(mtime), true, true);
}
