# PawMatch

A private, offline photo search tool for missing pets. An owner or shelter volunteer can compare one animal with a batch of recent sightings in a single browser tab.

## Use PawMatch

Open the built HTML file in a recent desktop browser with WebAssembly SIMD support. No account, server, extension, or API key is needed.

1. Choose up to five centered photos of the same missing pet. Include different angles.
2. Add up to 100 candidate photos in JPEG, PNG or WebP format. Use one animal per photo. Crop distracting backgrounds first.
3. Select **Find matches**. Open a result to compare markings side by side. Use the star to save leads.
4. Export a CSV before changing inputs or closing the tab. It includes all filenames, ranks, cosine similarities and shortlist flags.

The app searches only the photos you provide. Nothing is uploaded. No photos or rankings are written to browser storage. Keep exported filenames private.

## Build from source

Use Node.js 20 or newer and npm. From the repository root run

```sh
npm ci
npm test
npm run build
```

The build retrieves a pinned quantized ONNX model from Hugging Face and verifies its SHA-256. A verified model.onnx in the project root can be reused. Open **dist/index.html** directly or serve the dist folder on any static host. All runtime assets are embedded in that one file, approximately 45 MiB. The source template alone will not run.

## What the ranking means

PawMatch takes a square center crop covering 87.5% of the shorter edge, resizes it to 224 pixels, and normalizes RGB channels. [DINOv2 Small](https://huggingface.co/Xenova/dinov2-small) produces an image descriptor. Each result gets its best cosine similarity across reference images. Images are processed sequentially on the device.

This general-purpose model has no validated pet identification accuracy. It can match scenery, breed or coat colour, and can miss an animal near the edge. Even a collection containing no matches will have a first result. Verify ownership and sighting details independently before arranging a handover.

## Contribute

Run the tests and rebuild. Check matching, invalid files, shortlist filtering, CSV and reset in a browser. For a smoke test include a duplicate among different animals. For meaningful evaluation use permissioned, independently taken photos of known individuals, include lookalikes and absent pets, and report top-1 and top-5 retrieval separately. Keep personal photos and location data out of issues and commits.

## Licences

PawMatch code is MIT licensed. [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) is distributed under its MIT licence. The build adapts the runtime loader for an inline module. [DINOv2](https://github.com/facebookresearch/dinov2) is Apache 2.0 licensed. The ONNX conversion is provided by Xenova. Licence texts are bundled with the app.
