type State = subscriptions::SubscriptionState;
async fn register(root: &InternedPath, optional: &InternedPath, start: SystemTime) -> State {
    let s = State::default();
    s.update_with_start_time(Default::default(), (vec![root.clone()], vec![]), (vec![optional.clone()], vec![]), start, false).await.unwrap();
    s
}
async fn pass(s: &State, root: &InternedPath, initial: bool, start: SystemTime) -> Vec<InternedPath> {
    let out = scan::scan_directory(&s.manager, root, initial, false, Some(rspack_util::time::system_time_to_millis(start)), &[]).await;
    out.events.into_iter().map(|e| {
        if e.path.file_name() == Some(std::ffi::OsStr::new("optional.js")) { assert_eq!(e.kind, FsEventKind::Create); }
        e.path
    }).collect()
}
