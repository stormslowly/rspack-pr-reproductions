type State = paths::PathManager;

fn monitors_intermediate(state: &State, dir: &InternedPath) -> bool {
    state.watchers.get(dir).is_some_and(|dw| dw.nested_watching)
}

async fn bind(paths: State, _: Vec<InternedPath>, _: Option<&InternedPath>) -> State { paths }
async fn update(state: &State, removed: Vec<InternedPath>) {
    state.reset();
    state.update_with_start_time(Default::default(), (vec![], removed), Default::default(), SystemTime::now()).await.unwrap();
}
