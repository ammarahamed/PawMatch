# PawMatch

A lost-and-found directory with local AI photo search and a separate, fully offline batch matcher.

## Start the directory

With Node.js 22.13 or newer, run these commands in the project folder.

```sh
npm ci
npm run build
npm test
npm start
```

Open [PawMatch](http://127.0.0.1:8787). The directory binds to this computer by default. Reports persist in data/pawmatch.sqlite and are shared by visitors using the same server. Keep that database private and outside Git. A static host can serve the standalone matcher only.

- Owners can post a missing animal, two pet photos, area, date, description, optional reward, profile photo, biography and contact details. Finders can post sightings. Save the removal code to close the report after a reunion. The server stores only its hash.
- After posting, the first photo is checked against reports of the same species from the opposite category. All reports are community submissions. No external sources are searched. Select **All pets** to broaden the search.
- For a private search, choose **Lost** or **Found** and add a reference photo directly to **Search by photo**. DINOv2 scores the closest view per report on your device. Contact links and profile data are visible to anyone with directory access. The service does not verify ownership.
## Community and services

[Community](http://127.0.0.1:8787/community) is a chronological feed for updates, adoptions, events, reunions and requests for help. Add a photo or search by area, category and keywords.

[Services](http://127.0.0.1:8787/services) lists veterinary clinics, shops, rescue groups, groomers, trainers, pet transport providers and other businesses. A listing can include a logo, contact details, opening hours and an HTTPS website. Listings are self-submitted and unverified. The feed and listings are separate from photo search. Keep the private removal code issued after publication.

## Bring your own key

1. From **Find pets**, choose **AI settings**. Select Google Gemini, OpenAI, xAI, OpenRouter, Ollama or a compatible endpoint. Pick up to three vision models from one provider. OpenRouter can load its current model catalogue without a key. Its image-input filters cannot confirm multi-image support or account access.
2. Enter a restricted provider API key and save. The key lives in page memory. Clearing it or reloading the page resets the selection. Use a trusted copy of the app and a trusted endpoint. The browser calls that endpoint directly. No key is stored in SQLite. Access depends on the provider allowing browser requests.
3. Choose a search photo. DINOv2 ranks the directory locally. Open a consenting report for a comparison of markings or review the first two to four eligible results together. Review the photos, endpoint and request count before sending. Providers may retain images or bill for requests. Only pet photos are included. Keep people and private information out of those photos.
4. For a shortlist, each model returns an ordering. Valid rankings are combined by sum of positions, preserving local order on ties. Reviewed candidates appear first, with remaining results in local order. Responses with missing or duplicated candidates are discarded. Results are leads for human review. The offline HTML tool has no network or cloud settings.

This is a local pilot. A public deployment needs a persistent backend, HTTPS, abuse prevention, moderation and a privacy and removal process. Review contact visibility before opening access. For large directories, move embedding indexing off the browser. The current client reads every matching listing and downloads its photos during ranking.

## Use the standalone offline matcher

Open the built HTML file in a recent desktop browser with WebAssembly SIMD support. No account, server, extension, or API key is needed.

1. Choose up to five centered photos of the same missing pet. Include different angles.
2. Add up to 100 candidate photos in JPEG, PNG or WebP format. Use one animal per photo. Crop distracting backgrounds first.
3. Select **Find matches**. Open a result to compare markings side by side. Use the star to save leads.
4. Export a CSV before changing inputs or closing the tab. It includes all filenames, ranks, cosine similarities and shortlist flags.

The app searches only the photos you provide. Nothing is uploaded. No photos or rankings are written to browser storage. Keep exported filenames private.

## Build from source

Use Node.js 22.13 or newer and npm. From the repository root run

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
