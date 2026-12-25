# Sun Yat-sen Mausoleum, Step by Step

[繁體中文](README.md)

![Sacrificial hall](docs/images/hall-exterior.jpg)

The Sun Yat-sen Mausoleum (中山陵) rebuilt in the browser, stone by stone and tile by tile, in the order it was actually built between 1926 and 1931; then, up to 1937 and the war, the park round it: its buildings rise in the years they were finished, and the pine saplings planted on the bare mountain grow into a wood.

## History

Sun Yat-sen died in Beijing in March 1925, wishing to be buried at Purple Mountain in Nanjing. The tomb was chosen by open competition, and the design of Lü Yanzhi (呂彥直), shaped like an alarm bell in plan, won first place. It was built in three contracts from 1926 and finished in 1931; the state funeral, the 奉安大典, was held on 1 June 1929.

The mausoleum climbs its axis in 392 steps and ten platforms:

- **Bo'ai Archway:** inscribed "博愛" (universal love).
- **Gate:** inscribed "天下為公" (the world belongs to all).
- **Stele pavilion:** the stele reads "The Kuomintang buried Premier Sun here".
- **Sacrificial hall:** "天地正氣" over the door, the seated statue inside, and the Outline of National Reconstruction and Sun's Testament carved on the walls.
- **Tomb chamber:** "浩氣長存" over its door, a domed room holding the recumbent statue.

## About this work

The page animates this construction. On the first visit it opens with the build, the buildings rising in the order of the three contracts, then a view from above of the park growing from 1931 to 1937 (you can skip it); then you stand before the archway and walk, in first person: up the steps, through the gate and past the stele pavilion to the hall and its seated statue, and on into the tomb chamber to the recumbent figure. While walking you can still play or scrub the timeline and watch the buildings rise round you. The 步行 button switches to the view from above, and the place menu goes straight to any part of the mausoleum. 明孝陵, 靈谷寺 and the city are only backdrop: from the hall terrace you can look out over them.

Controls: on a computer, WASD or the arrow keys to move, drag to look (click to lock the pointer, Esc to release), Shift to walk faster; on a phone, the stick at the lower left to move and a drag to look.

![Inside the hall](docs/images/hall-interior.jpg)

This is an illustrative reconstruction with deliberate simplifications:

- The tomb road is shortened from about 480 m to 130 m so that it can be viewed comfortably.
- Trees are drawn with leaf cards, by the species the sources name (檜柏, cedar, young pine, plane tree); spacing, heights and the patches of old wood are mostly estimated.
- The surrounding Zijin Mountain and Nanjing follow measured elevation and fade into haze; water outlines are modern, and the city itself is not rebuilt.
- The Ming city wall and the 中山大道 are traced from modern maps; the demolished stretches of wall are estimated.
- 明孝陵, 靈谷寺 and the other park buildings are massing models placed from modern maps; some sizes come from sources and the rest are estimated. 流徽湖 is missing, since the elevation data has no lake in it.
- Only the mausoleum is built piece by piece; the buildings and city roads round it rise whole in the year they were finished. Most city road widths are estimated; the houses inside the wall are generated grey-roofed masses by an estimated density, for the distant view, not the real street blocks.
- The total step count follows the record; some flight splits are estimated.
- Inscriptions are extracted or traced from photographs, some set in fonts; not all are the original hand.
- Both statues were generated with AI from photographs and are only illustrative.
- Dimensions of individual parts are estimated from photographs and local gazetteers.

## Running it

You need Node.js 22.13 or newer and a browser with WebGL2. No API key is required.

```sh
npm ci
npm run dev
npm run build
npm run preview
```

## Credits and licence

Sources and licences for the photographs behind the inscriptions, the statue models and other material are listed in [CREDITS.md](CREDITS.md). The statue heads are taken from "Sun Yat Sen Statue" by akidai on Sketchfab, licensed CC BY 4.0.

The code is released under the MIT licence, see [LICENSE](LICENSE). Three.js and the other npm packages keep their own licences.

## For developers

Architecture and asset regeneration are in [docs/](docs/): [ARCHITECTURE.md](docs/ARCHITECTURE.md), [ASSETS.md](docs/ASSETS.md).
