use std::{
    io,
    path::{Path, PathBuf},
};

use rspack_allocative::FlameGraphBuilder;
use rspack_resolver::{FileMetadata, FileSystem, ResolveOptions, ResolverGeneric};

const LARGE_MODULE: usize = 8 * 1024 * 1024;

struct MemoryFs {
    module: Vec<u8>,
}

#[async_trait::async_trait]
impl FileSystem for MemoryFs {
    async fn read(&self, path: &Path) -> io::Result<Vec<u8>> {
        if path == Path::new("/project/entry.js") {
            Ok(self.module.clone())
        } else {
            Err(io::ErrorKind::NotFound.into())
        }
    }

    async fn read_to_string(&self, path: &Path) -> io::Result<String> {
        String::from_utf8(self.read(path).await?)
            .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
    }

    async fn metadata(&self, path: &Path) -> io::Result<FileMetadata> {
        if path == Path::new("/project/entry.js") {
            Ok(FileMetadata::new(true, false, false))
        } else if path == Path::new("/") || path == Path::new("/project") {
            Ok(FileMetadata::new(false, true, false))
        } else {
            Err(io::ErrorKind::NotFound.into())
        }
    }

    async fn symlink_metadata(&self, path: &Path) -> io::Result<FileMetadata> {
        self.metadata(path).await
    }

    async fn canonicalize(&self, path: &Path) -> io::Result<PathBuf> {
        self.metadata(path).await?;
        Ok(path.to_owned())
    }
}

async fn capture(bytes: usize) -> (usize, bool) {
    let fs = MemoryFs { module: vec![b' '; bytes] };
    let resolver = ResolverGeneric::new_with_file_system(fs, ResolveOptions::default());
    let resolved = resolver.resolve("/project", "./entry").await.unwrap();
    assert_eq!(resolved.path(), Path::new("/project/entry.js"));

    let mut builder = FlameGraphBuilder::with_shared_ownership();
    builder.visit_root(&resolver);
    let snapshot = builder.finish();
    let opaque_fs = snapshot.warnings().lines().any(|line| {
        line.contains("Unobserved nested allocations: dyn rspack_resolver::file_system::FileSystem")
    });
    (snapshot.flamegraph().total_size(), opaque_fs)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let (empty, _) = capture(0).await;
    let (large, opaque) = capture(LARGE_MODULE).await;
    println!("empty={empty} large={large} growth={} opaque_fs={opaque}", large - empty);
}
