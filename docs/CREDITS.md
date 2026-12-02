# Credits

## Exercise photos

Photos come from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) by yuhonas.

The repository `LICENSE.md` is the [Unlicense](https://unlicense.org): the dataset, including the exercise images, is dedicated to the public domain. Verified from the copy cloned for this change (`LICENSE.md` begins “This is free and unencumbered software released into the public domain.” and points at unlicense.org).

Ballast stores a small WebP of the first frame for each matched move in `public/moves/`. The map from a Ballast exercise id to that file is `src/data/photos.json`. `src/data/photo-sources.json` records which free-exercise-db exercise the photo came from. Sandbag moves use the closest barbell, dumbbell, or kettlebell version of the same pattern. Nothing is loaded from GitHub at runtime.

## Icons

Moves without a close photo use icons from [Phosphor](https://github.com/phosphor-icons/core), regular weight. Phosphor is MIT licensed (Copyright (c) 2023 Phosphor Icons). The path data we ship is in `src/data/phosphor.json`.

No Gravl artwork is used.
