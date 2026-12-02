type State = ();
async fn bind(_: &FsWatcher, _: Vec<InternedPath>) -> State {}
fn snapshot(w: &FsWatcher, _: &State) -> (TimeInfoEntries, TimeInfoEntries) { w.collect_time_info_entries() }
async fn withdraw(w: &FsWatcher, _: &State, outer: InternedPath) { update(w, vec![], vec![outer]).await; }
