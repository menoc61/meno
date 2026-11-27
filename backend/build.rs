fn main() -> Result<(), Box<dyn std::error::Error>> {
    std::env::set_var("PROTOC", protoc_bin_vendored::protoc_bin_path()?);
    tonic_build::configure()
        .compile_protos(&["../shared/proto/meno.proto"], &["../shared/proto"])?;
    println!("cargo:rerun-if-changed=../shared/proto/meno.proto");
    Ok(())
}
