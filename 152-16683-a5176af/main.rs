use std::path::{Path, PathBuf};
use rspack_resolver::{ResolveOptions, Resolver, TsconfigOptions, TsconfigReferences};

fn options(root: &Path, _map: &str) -> ResolveOptions {
    ResolveOptions {
        tsconfig: Some(TsconfigOptions {
            config_file: root.join("tsconfig.json"),
            references: TsconfigReferences::Disabled,
        }),
        #[cfg(feature = "mapped")]
        package_map: Some(root.join(_map)),
        ..Default::default()
    }
}

fn main() {
    futures::executor::block_on(async {
        let root = PathBuf::from(std::env::args().nth(1).unwrap());
        let first = Resolver::new(options(&root, "map-one.json"));
        let second = first.clone_with_options(options(&root, "map-two.json"));
        let independent = Resolver::new(options(&root, "map-two.json"));
        for (label, resolver) in [("first", first), ("shared", second), ("independent", independent)] {
            let result = resolver.resolve(&root, "@alias").await.unwrap();
            println!("{label}={}", result.path().strip_prefix(&root).unwrap().display());
        }
    });
}
