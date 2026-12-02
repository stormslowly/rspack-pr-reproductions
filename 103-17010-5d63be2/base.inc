fn indexed_ancestor(watcher: &FsWatcher, path: &InternedPath) -> bool {
  watcher.path_manager.may_contain_records(path)
}
