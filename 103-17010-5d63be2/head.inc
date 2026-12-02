fn indexed_ancestor(watcher: &FsWatcher, path: &InternedPath) -> bool {
  watcher.path_manager.watchers.has_descendant_dw(path)
}
