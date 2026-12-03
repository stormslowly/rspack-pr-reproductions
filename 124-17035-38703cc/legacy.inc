type State = paths::PathManager;
async fn register(root: &InternedPath, optional: &InternedPath, start: SystemTime) -> State {
    let s = State::default();
    s.update_with_start_time(Default::default(), (vec![root.clone()], vec![]), (vec![optional.clone()], vec![]), start).await.unwrap();
    s
}
async fn pass(s: &State, _: &InternedPath, _: bool, start: SystemTime) -> Vec<InternedPath> {
    s.scan_contexts(start).await
}
