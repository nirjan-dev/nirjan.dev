---
publishDate: "2026-12-28T06:40:00Z"
title: "Building a release binary with the go build command"
tags:
  - "golang"
  - "release-engineering"
excerpt: "Command reference on how to build a golang binary."
showExcerpt: false
---

Use this command to build golang binaries.

```sh
GOOS=linux \
GOARCH=amd64 \
CGO_ENABLED=0 \
go build \
  -trimpath \
  -buildvcs=false \
  -ldflags="-s -X main.version=1.0.0" \
  -o appname \
  ./path/to/main
```

Here's what each setting does:

- **GOOS**: Select the OS to build the binary for otherwise it will pick the same OS as the one you run the command from.
- **GOARCH**: Select the CPU architecture for the target binary
- **CGO_ENABLED**: Disable or enable cgo. When cgo is enabled it depends on the libraries of the target system. Most often you will want to have static binaries (you can check with the **ldd** command) for maximum portability.
- **trimpath**: removes local file system paths from binaries. By default things like stack traces can include the full path from the build machine
- **buildvcs**: Setting it to false disables automatically injecting git metadata into the binary
- **ldflags:** Passes arguments to the linker, -s means it strips debugging info which makes the binary smaller and -X lets you pass variables to be injected during linking, this can be used to add version information to the release. If you have a version var in the main package, it will get replaced during linking. (note: constants can't be changed this way and it only works on string variables)
- **-o**: sets the output name
