type State = paths::PathManager;
async fn bind(paths: State, _: Vec<InternedPath>) -> State { paths }
async fn withdraw(state: &State, mid: InternedPath) {
    state.reset();
    state.update_with_start_time(Default::default(), (vec![], vec![mid]), Default::default(), SystemTime::now()).await.unwrap();
}
