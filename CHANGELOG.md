# Changelog

## [1.3.0](https://github.com/kthaisociety/KTH-Course-Community/compare/v1.2.0...v1.3.0) (2026-12-16)


### Features

* **ui:** rebrand Course Community in the KTH AI Society identity ([#275](https://github.com/kthaisociety/KTH-Course-Community/issues/275)) ([e8625d2](https://github.com/kthaisociety/KTH-Course-Community/commit/e8625d27a6a5a935cad68d4190b5e06d7c9b6c94))


### Bug Fixes

* **search:** improve course ranking and add exam filtering ([#273](https://github.com/kthaisociety/KTH-Course-Community/issues/273)) ([d7b0056](https://github.com/kthaisociety/KTH-Course-Community/commit/d7b0056feee5b8cfac985bf009343869fa76843d))

## [1.2.0](https://github.com/kthaisociety/KTH-Course-Community/compare/v1.1.0...v1.2.0) (2026-12-12)


### Features

* **course-analyses:** show KTH's published course analyses beside the reviews ([#272](https://github.com/kthaisociety/KTH-Course-Community/issues/272)) ([daf06b1](https://github.com/kthaisociety/KTH-Course-Community/commit/daf06b1532c5cfc565c2d662b1c655fff64b0476))
* **dev:** a local Postgres in Docker, and a test ingest of any size ([#269](https://github.com/kthaisociety/KTH-Course-Community/issues/269)) ([0bf44d8](https://github.com/kthaisociety/KTH-Course-Community/commit/0bf44d8f200704a00527483909b182d4d4c5831a))

## [1.1.0](https://github.com/kthaisociety/KTH-Course-Community/compare/v1.0.1...v1.1.0) (2026-11-26)


### Features

* add a bunch of relevant agent skills ([9cff3fc](https://github.com/kthaisociety/KTH-Course-Community/commit/9cff3fcb26673169d1c1c8ce7607bc53eb1fe3af))
* add AI coding agent stuff and document it ([0ed0f6e](https://github.com/kthaisociety/KTH-Course-Community/commit/0ed0f6e22863d95c8273df74a832204b4116982e))
* add AIS logo and divider to topbar and sidebar ([#29](https://github.com/kthaisociety/KTH-Course-Community/issues/29)) ([b4abf72](https://github.com/kthaisociety/KTH-Course-Community/commit/b4abf724600d027f22e80805ca65d0c942fa610d))
* add MIT license ([d612252](https://github.com/kthaisociety/KTH-Course-Community/commit/d6122521093dab8d9f7422a0c5d86fd883dcce43))
* **auth:** one avatar, and the reader's picture wherever they are named ([#234](https://github.com/kthaisociety/KTH-Course-Community/issues/234)) ([5335e9a](https://github.com/kthaisociety/KTH-Course-Community/commit/5335e9ab2bda631d42bb367507f22306872224ec))
* **course:** course review aggregation — the numbers the course card renders ([#67](https://github.com/kthaisociety/KTH-Course-Community/issues/67)) ([#84](https://github.com/kthaisociety/KTH-Course-Community/issues/84)) ([2093f70](https://github.com/kthaisociety/KTH-Course-Community/commit/2093f70ba94f9971c34af2a7435ba44ee6c34eb9))
* **db:** add target schema compatibility migrations ([#72](https://github.com/kthaisociety/KTH-Course-Community/issues/72)) ([56311e0](https://github.com/kthaisociety/KTH-Course-Community/commit/56311e0605b084e9a2fc45e5dbc3aad0abb60570))
* **db:** add target schema definitions ([#62](https://github.com/kthaisociety/KTH-Course-Community/issues/62)) ([#71](https://github.com/kthaisociety/KTH-Course-Community/issues/71)) ([933d443](https://github.com/kthaisociety/KTH-Course-Community/commit/933d443c381f13691d4b2bb49b32f2d66704417c))
* **docker:** apply the committed migrations when the container starts ([#261](https://github.com/kthaisociety/KTH-Course-Community/issues/261)) ([681c708](https://github.com/kthaisociety/KTH-Course-Community/commit/681c70882f86a71ca2d628b865a2c7df9c30013a))
* **docker:** bundle ingest and the backfills into the image ([#263](https://github.com/kthaisociety/KTH-Course-Community/issues/263)) ([3b39a39](https://github.com/kthaisociety/KTH-Course-Community/commit/3b39a39ec89e9cb272365161ad6d6b0da4dddf43))
* **graph:** community graph placement, backbone anchors and bounded viewport query ([#65](https://github.com/kthaisociety/KTH-Course-Community/issues/65)) ([#78](https://github.com/kthaisociety/KTH-Course-Community/issues/78)) ([bfb7536](https://github.com/kthaisociety/KTH-Course-Community/commit/bfb7536d8aaaffb3a4830744bf686119f16fe54f))
* **graph:** one origin-centred window for everyone, and a placement backfill ([#222](https://github.com/kthaisociety/KTH-Course-Community/issues/222)) ([7dbb9ae](https://github.com/kthaisociety/KTH-Course-Community/commit/7dbb9ae6cb28eff2fad3c8295d1cf4c09f002888))
* **graph:** place every account in the community graph ([#82](https://github.com/kthaisociety/KTH-Course-Community/issues/82)) ([#118](https://github.com/kthaisociety/KTH-Course-Community/issues/118)) ([6df66d1](https://github.com/kthaisociety/KTH-Course-Community/commit/6df66d168202aec36d2915255bf5dee5869f6e9c))
* **guest:** open Saved and My Page to signed-out readers ([#194](https://github.com/kthaisociety/KTH-Course-Community/issues/194)) ([c2edad6](https://github.com/kthaisociety/KTH-Course-Community/commit/c2edad693b397df86529de2e44b6e20e9a2126fb))
* **landing:** a community view for the whole graph, and a fade where it meets the header ([#258](https://github.com/kthaisociety/KTH-Course-Community/issues/258)) ([55b7b8f](https://github.com/kthaisociety/KTH-Course-Community/commit/55b7b8fa1e7f56c8bd98b32f200e5ead9cc506b1)), closes [#246](https://github.com/kthaisociety/KTH-Course-Community/issues/246)
* **landing:** drift, travelling signals and burst-on-click in the hero ([#207](https://github.com/kthaisociety/KTH-Course-Community/issues/207)) ([e66efe6](https://github.com/kthaisociety/KTH-Course-Community/commit/e66efe6b7d83d1a8f1c33956dc08e4344b9cdc6e))
* **landing:** link the app's pages from the header ([#253](https://github.com/kthaisociety/KTH-Course-Community/issues/253)) ([c40cd90](https://github.com/kthaisociety/KTH-Course-Community/commit/c40cd9044c9499580672862e25986d77077105d8)), closes [#252](https://github.com/kthaisociety/KTH-Course-Community/issues/252)
* monorepo cleanup, bun, and TanStack Query ([#57](https://github.com/kthaisociety/KTH-Course-Community/issues/57)) ([0367831](https://github.com/kthaisociety/KTH-Course-Community/commit/03678312e01539de8061a4c25b1f48e7cae5bf41))
* **my-page:** a review unfolds on its card, and both columns stay ([#235](https://github.com/kthaisociety/KTH-Course-Community/issues/235)) ([b696953](https://github.com/kthaisociety/KTH-Course-Community/commit/b696953f120bb4d238eacbcc0796a4430ccc2ded))
* **plan:** plan a whole programme with master's eligibility and degree-project credits ([#255](https://github.com/kthaisociety/KTH-Course-Community/issues/255)) ([0d993cd](https://github.com/kthaisociety/KTH-Course-Community/commit/0d993cd4b1b947c62d79036926fea8cf39eb0205)), closes [#254](https://github.com/kthaisociety/KTH-Course-Community/issues/254)
* **plan:** progress at a glance, adding from the grid, and checks to trust ([#265](https://github.com/kthaisociety/KTH-Course-Community/issues/265)) ([a30c1d7](https://github.com/kthaisociety/KTH-Course-Community/commit/a30c1d715cdd9f55f72d6c2bd5a3bb81d707280c)), closes [#264](https://github.com/kthaisociety/KTH-Course-Community/issues/264)
* reinstall all shadcn components and reset theme so they are correct and up to date ([cb03cc0](https://github.com/kthaisociety/KTH-Course-Community/commit/cb03cc00cf52b9211bdd6a1cc4894d18fbdae764))
* **reviews:** one review editor, in the page rather than in a dialog ([#227](https://github.com/kthaisociety/KTH-Course-Community/issues/227)) ([ae36d14](https://github.com/kthaisociety/KTH-Course-Community/commit/ae36d14a21186d3161142f7340a1d4b991ee8ffc))
* **reviews:** switch the review domain to the target columns and contract the review migration ([#75](https://github.com/kthaisociety/KTH-Course-Community/issues/75)) ([#81](https://github.com/kthaisociety/KTH-Course-Community/issues/81)) ([9a12a98](https://github.com/kthaisociety/KTH-Course-Community/commit/9a12a9863c34e8c68a513461ccd663949c717a1c))
* **search:** move course search state to course_explore ([#77](https://github.com/kthaisociety/KTH-Course-Community/issues/77)) ([#99](https://github.com/kthaisociety/KTH-Course-Community/issues/99)) ([48bb338](https://github.com/kthaisociety/KTH-Course-Community/commit/48bb33818dbb7219730a6862d0c701e284295233))
* **server:** saved, taken and collections domains ([#64](https://github.com/kthaisociety/KTH-Course-Community/issues/64)) ([#79](https://github.com/kthaisociety/KTH-Course-Community/issues/79)) ([5c388ed](https://github.com/kthaisociety/KTH-Course-Community/commit/5c388edb38a34c287c0bc7992943ebcf4d9dd44a))
* **taken:** open /taken to signed-out visitors, gating at the keep step ([#200](https://github.com/kthaisociety/KTH-Course-Community/issues/200)) ([c36a753](https://github.com/kthaisociety/KTH-Course-Community/commit/c36a7533a0fa573939adaa2219f494e5c2694c66))
* **transcript:** bound PDF parsing CPU for transcript upload ([#121](https://github.com/kthaisociety/KTH-Course-Community/issues/121)) ([b4b0059](https://github.com/kthaisociety/KTH-Course-Community/commit/b4b005996ad313a95c40ec747f802fa8720946cb))
* **transcript:** Ladok transcript import as proposed taken courses ([#66](https://github.com/kthaisociety/KTH-Course-Community/issues/66)) ([#80](https://github.com/kthaisociety/KTH-Course-Community/issues/80)) ([f3bd76b](https://github.com/kthaisociety/KTH-Course-Community/commit/f3bd76b9a45fbf563f8bd2563f4430ac60d68c38))
* update ai example feature ([71a456a](https://github.com/kthaisociety/KTH-Course-Community/commit/71a456ab9157f3ef2fb52e25d7ef1683afc5c273))
* **web:** frontend foundation — design tokens, auth dialog, component test harness ([#61](https://github.com/kthaisociety/KTH-Course-Community/issues/61)) ([fb01c43](https://github.com/kthaisociety/KTH-Course-Community/commit/fb01c436b653179d36bc903eb19f3da0acdc26b7))


### Bug Fixes

* **auth,search:** one sign-in card everywhere, and a search bar that neither rings its text nor zooms a phone ([#210](https://github.com/kthaisociety/KTH-Course-Community/issues/210)) ([fc717a5](https://github.com/kthaisociety/KTH-Course-Community/commit/fc717a59f391bae58e710d49ff62bb9b83a7acb6))
* backend routes and login bug ([#5](https://github.com/kthaisociety/KTH-Course-Community/issues/5)) ([e847702](https://github.com/kthaisociety/KTH-Course-Community/commit/e8477027489d9246dc23cebd7ca32777442432d9))
* correction of year in license ([e56570f](https://github.com/kthaisociety/KTH-Course-Community/commit/e56570f913e5794a9bb0baf019f3fbc02360d94a))
* **db:** let the committed migrations build an empty database ([#260](https://github.com/kthaisociety/KTH-Course-Community/issues/260)) ([71417c8](https://github.com/kthaisociety/KTH-Course-Community/commit/71417c8d6555a22c05747f949935d7b492c70042))
* delete macOS lockfile in Docker to get linux-musl native binaries ([472ed0a](https://github.com/kthaisociety/KTH-Course-Community/commit/472ed0ac640c1520121fd4bbda334fbef882b438))
* endpoints and types refactoring ([#18](https://github.com/kthaisociety/KTH-Course-Community/issues/18)) ([0556334](https://github.com/kthaisociety/KTH-Course-Community/commit/05563342edd52afcf872118f56afdcfd38f44fd5))
* ensure lightningcss native binary present in Docker build ([468e4eb](https://github.com/kthaisociety/KTH-Course-Community/commit/468e4ebf780990f4054f4b6da129844efef63a72))
* include all workspace package.json files for npm ci ([a37cf4a](https://github.com/kthaisociety/KTH-Course-Community/commit/a37cf4a5a7c81bc2bf1d0c8f99d5149c53f9a7d2))
* **ingest:** read courses from kth.se course pages, as KOPPS is closed ([#256](https://github.com/kthaisociety/KTH-Course-Community/issues/256)) ([#257](https://github.com/kthaisociety/KTH-Course-Community/issues/257)) ([e6fc643](https://github.com/kthaisociety/KTH-Course-Community/commit/e6fc6438ecb103c5a247e58f6cf27975f5706f72))
* **landing:** fit the landing page to a laptop viewport ([#198](https://github.com/kthaisociety/KTH-Course-Community/issues/198)) ([0a66546](https://github.com/kthaisociety/KTH-Course-Community/commit/0a66546a945e23d881e0a31ea4e391548cfdcc3b))
* **landing:** keep graph clear of header ([#243](https://github.com/kthaisociety/KTH-Course-Community/issues/243)) ([f1da5ba](https://github.com/kthaisociety/KTH-Course-Community/commit/f1da5ba9c453d26e6d2afcd7bcc9a814b4f266e6))
* **landing:** preserve visible community nodes ([#245](https://github.com/kthaisociety/KTH-Course-Community/issues/245)) ([05d4e5c](https://github.com/kthaisociety/KTH-Course-Community/commit/05d4e5c8facff8fb7e4a386d852e966916aa5223))
* **landing:** put the hero copy and search bar back on the artboard ([#195](https://github.com/kthaisociety/KTH-Course-Community/issues/195)) ([064e3b0](https://github.com/kthaisociety/KTH-Course-Community/commit/064e3b04c6302516d687521022de5d69c2ff81fd))
* **landing:** re-land the hero spacing, with more room above the search bar ([#197](https://github.com/kthaisociety/KTH-Course-Community/issues/197)) ([fb3caa3](https://github.com/kthaisociety/KTH-Course-Community/commit/fb3caa30a622853a066d737ac91af3d124e5fc39))
* make frontend buildable ([194ed8d](https://github.com/kthaisociety/KTH-Course-Community/commit/194ed8d362fc0636bcb06505cfda0dc7fa609737))
* package and security updates ([#17](https://github.com/kthaisociety/KTH-Course-Community/issues/17)) ([3c01910](https://github.com/kthaisociety/KTH-Course-Community/commit/3c01910a0271d398387d3e0b2b1b2dffc4d15460))
* pin Docker bun to 1.3.14 so frozen lockfile matches ([2364126](https://github.com/kthaisociety/KTH-Course-Community/commit/23641260ac1d00637fd602c1f7813c55807af28e))
* remove redundant supertokens-node install that prunes native deps ([946e449](https://github.com/kthaisociety/KTH-Course-Community/commit/946e449011515c028d5ee4309c1e84656f5518e7))
* **review_fe:** aftermath, schema entries ([#21](https://github.com/kthaisociety/KTH-Course-Community/issues/21)) ([8f3d292](https://github.com/kthaisociety/KTH-Course-Community/commit/8f3d2928ab05f45ae65ff8565eacc4619c7347fd))
* review_system/aftermath ([#22](https://github.com/kthaisociety/KTH-Course-Community/issues/22)) ([a7c6448](https://github.com/kthaisociety/KTH-Course-Community/commit/a7c6448ec7ae1f4d4e07617aab6cbf332093abe0))
* **search:** a school filter that offers schools, and fits a phone ([#220](https://github.com/kthaisociety/KTH-Course-Community/issues/220)) ([#221](https://github.com/kthaisociety/KTH-Course-Community/issues/221)) ([cc687c2](https://github.com/kthaisociety/KTH-Course-Community/commit/cc687c2c0155e84f877fb30b9c5bb1bd0c2490de))
* small fix of error caused by Greplite ([a26a05a](https://github.com/kthaisociety/KTH-Course-Community/commit/a26a05ad5fa1e0b4ff01c14160d31bae027d57e3))
* solve issues with dev server not working ([7fafb43](https://github.com/kthaisociety/KTH-Course-Community/commit/7fafb43a0c6a886e4738048545a510332849c6cf))
* solved some failing tests due to new backend route changes  ([#6](https://github.com/kthaisociety/KTH-Course-Community/issues/6)) ([a1deb44](https://github.com/kthaisociety/KTH-Course-Community/commit/a1deb442433088debefc151b55d3393376b18d7a))
* spring cleaning of repo (tracking and linter) ([#12](https://github.com/kthaisociety/KTH-Course-Community/issues/12)) ([bba6659](https://github.com/kthaisociety/KTH-Course-Community/commit/bba6659f51084129caedac7f499b677574096f2e))
* stop /search prerender from loading jsdom via isomorphic-dompurify ([1b7dc0e](https://github.com/kthaisociety/KTH-Course-Community/commit/1b7dc0eb2230bd665602d6520c13f72cf36ab5a0))
* **taken:** one search bar, and a focus ring that lands on it ([#228](https://github.com/kthaisociety/KTH-Course-Community/issues/228)) ([7b9fdc9](https://github.com/kthaisociety/KTH-Course-Community/commit/7b9fdc9de6277ace6ab20cd58f4da6dc6acb61fe))
* **taken:** validate manual attendance year ([#239](https://github.com/kthaisociety/KTH-Course-Community/issues/239)) ([e0182c8](https://github.com/kthaisociety/KTH-Course-Community/commit/e0182c8e76a4cd512a6149669458cbc7535c09b1))
* **transcript:** accept degree-project course codes ([#238](https://github.com/kthaisociety/KTH-Course-Community/issues/238)) ([3fb6a68](https://github.com/kthaisociety/KTH-Course-Community/commit/3fb6a688b45678ecee91528fc18e637d1c3fd6f2))
* **transcript:** count only changed fills ([#240](https://github.com/kthaisociety/KTH-Course-Community/issues/240)) ([d4786fa](https://github.com/kthaisociety/KTH-Course-Community/commit/d4786fa379f13d1247befb16d1a0c41d47c744e7))
* **transcript:** persist fill-only imports ([#237](https://github.com/kthaisociety/KTH-Course-Community/issues/237)) ([350348e](https://github.com/kthaisociety/KTH-Course-Community/commit/350348eaeda7c3246d7f4ad47238a26e80e0a0f1))
* **transcript:** read real Ladok transcripts, which print no course codes ([#251](https://github.com/kthaisociety/KTH-Course-Community/issues/251)) ([90feae1](https://github.com/kthaisociety/KTH-Course-Community/commit/90feae19c2a0d5a47cb9d9cdb87e07d6e9f93c6c))
* update Dockerfiles to use shared/ instead of deleted types/ ([93bc64d](https://github.com/kthaisociety/KTH-Course-Community/commit/93bc64dbb83bebd96ccf96ceb11bf3f25211ce0d))
* use --workspace flag instead of --prefix for supertokens install ([1bfc3c1](https://github.com/kthaisociety/KTH-Course-Community/commit/1bfc3c1b5a5173b6f9ed6f21e7d67036fea029cc))
* use npm install instead of npm ci for cross-platform native deps ([40cdc12](https://github.com/kthaisociety/KTH-Course-Community/commit/40cdc12231a9b49746814926c474aefaa5f4c534))
* **workspace:** key the Offerings list on the round's id, not on what it displays ([#211](https://github.com/kthaisociety/KTH-Course-Community/issues/211)) ([ddd3c11](https://github.com/kthaisociety/KTH-Course-Community/commit/ddd3c11bb4d7525645a810c341a23ba879e7259b))
* **workspace:** page-scoped tabs, and level tab strips across Explore and Saved ([#205](https://github.com/kthaisociety/KTH-Course-Community/issues/205)) ([be12274](https://github.com/kthaisociety/KTH-Course-Community/commit/be122741aa41023e27e02cab66f76810e1e4e45f))
* **workspace:** prevent repeated review reveal ([#244](https://github.com/kthaisociety/KTH-Course-Community/issues/244)) ([419989f](https://github.com/kthaisociety/KTH-Course-Community/commit/419989f0d9e060ca9ec146d0e572364d307074e5))
