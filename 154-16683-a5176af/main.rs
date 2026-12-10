use std::path::PathBuf;
use rspack_resolver::{ResolveOptions, Resolver};

fn main() {
    let root = PathBuf::from(std::env::args().nth(1).unwrap());
    let resolver = Resolver::new(ResolveOptions {
        #[cfg(feature = "mapped")]
        package_map: Some(root.join("map.json")),
        ..Default::default()
    });
    let result = futures::executor::block_on(resolver.resolve(root.join("app"), "app/self")).unwrap();
    println!("{}", result.path().strip_prefix(&root).unwrap().display());
}
