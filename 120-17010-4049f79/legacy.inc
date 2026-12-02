type State = ();
async fn bind(_: &FsWatcher, _: &InternedPath) -> State {}
fn collect(w: &FsWatcher, _: &State) -> (TimeInfoEntries, TimeInfoEntries) { w.collect_time_info_entries() }
async fn update_context(w: &FsWatcher, _: &State, dirs: Diff) { watch(w, dirs, Default::default()).await; }
