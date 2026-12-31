# Divilment

An open-world crime caper set in the west of Ireland, in the spirit of Grand Theft Auto. Land at Knock airport, borrow a
tractor, and go anywhere you like: Charlestown, Curry, Tubbercurry, Ballinacarrow, Collooney, Ballysadare, Sligo,
Strandhill and Rosses Point. Somebody has stolen the Golden Spud, and you are going to get it back.

**Play it: https://buildrlab.github.io/buildr-divilment/** (phone, tablet or computer, nothing to install)

![Sligo](docs/sligo.jpg)
![Strandhill, with Knocknarea behind](docs/strandhill.jpg)
![Charlestown at night](docs/night.jpg)

- 23 jobs, from a chip delivery to a raid on a gang with a stolen cash machine, a speedboat and a stunt plane
- 8 races between the towns, with medals and best times
- A working farm near Curry: mow a meadow, bale it, bring in the cattle and dig a drain
- A shotgun, a hurley, a shovel, a rake and a fork, gardaí who come armed, and vehicles that burn
- 18 vehicles to borrow and keep, 83 golden sliotars and 19 ramps to find
- Murray's Bar on the square in Charlestown to walk into, with a game of darts inside
- Three small dares every day, the same three for everybody
- The story read out loud for children who can't read yet, bigger words, and buttons for either thumb (Settings)
- Progress can be kept as a file and brought back on another phone or computer (Settings)
- No blood. Anybody knocked down gets up again, and children can't be hit
- Every public road from Knock airport to Rosses Point at its real length, with its real lanes, limits, crossings and hills, and the real building outlines beside them. A button skips a long drive.

## Controls

| | Phone | Keyboard | Gamepad |
|---|---|---|---|
| Walk or drive | left thumb | WASD or arrows | left stick |
| Get in, get out, talk | Get in, Get out | E | Y |
| Jump, boost, climb in the plane | Jump or Boost | Space | A |
| Swing, fire, dig, blow the horn | red button | F or click | X |
| Change weapon | arrows button | Q or Tab | RB |
| Skid, dive in the plane | | Shift | B |
| Map, menu | ☰ | M, Esc | Back, Start |

## Run it yourself

```
npm install
npm run dev        # http://localhost:5173
npm run build      # makes dist/
```

`npm test` plays every job from start to finish with a pretend player (the dev server must be running, and it needs
Playwright). `ROUNDS.md` is the log of improvements.

## Credits

- Heights: Copernicus DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved.
- Map: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), through
  [Overture Maps](https://overturemaps.org), under the [ODbL](https://opendatacommons.org/licenses/odbl/). The files in
  `src/map` are made from it by `tools/bake.py` and `tools/grounds.py`.
- People, horses, dogs and farm animals: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatars, copyright (c) 2020 Microsoft
  (MIT, [licence](public/licences/rocketbox.txt)), fitted by `tools/folk/rocket.py`. The bride is made with
  [MakeHuman](http://www.makehumancommunity.org) (CC0).
- Skies and the rooms behind windows: [Poly Haven](https://polyhaven.com) (CC0), cut by `tools/skies.py` and `tools/rooms.py`.
- Movement: the [100STYLE](https://www.ianxmason.com/100style/) data set by Ian Mason and others (CC BY 4.0, cut and
  resampled), and data from mocap.cs.cmu.edu, created with funding from NSF EIA-0196217.
- Vehicles, all [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) from Sketchfab, simplified and
  recoloured by `tools/fleet.py`:
  - saloon: [Gourami - Luxury Saloon](https://sketchfab.com/3d-models/bf29aca039c447ab913608e3f6818875) by ministephen
  - hatchback: [Volvo 240 styled sedan car](https://sketchfab.com/3d-models/66697669831b47cea7874fc8c4544e74) by robinmikart
  - sports car: [Concept Car 039](https://sketchfab.com/3d-models/f17b9d37e0e34f15b4c2e417a98f5ed6) by unityfan777
  - jeep: [reDESIGN Land Rover Defender 1966](https://sketchfab.com/3d-models/02f808ab848841e8b590d637ecb91e54) by unityfan777
  - tractor: [Tractor](https://sketchfab.com/3d-models/e9e844f2f9364044a181ce8f38a83dc3) by sheldon.bean
  - quad: [Quad Bike 3d](https://sketchfab.com/3d-models/aa9d465112c8419a832f204e0d97fa52) by Deepu.Dra
  - van: [Chevrolet Damas](https://sketchfab.com/3d-models/70f8556e4b3840e7b975f0e000b54757) by own.guest
  - ice cream van: [Ice Cream Van](https://sketchfab.com/3d-models/7fd81f080cc348bebb40df06c627b26c) by polynoids
  - bus: [indonesian bus Ecoline](https://sketchfab.com/3d-models/fda12812ab1147b79c1a6c7aa3adc5f8) by agungkuncoro13021986
  - lorry and fire engine: [Japanese Box Truck (Fictional)](https://sketchfab.com/3d-models/656908d5ba1d4754850437966f8f0a14) by Calne
  - pickup, mart jeep and popemobile: [Generic Japan pickup](https://sketchfab.com/3d-models/ca1962844c344c048d5dd90d5750a610) by DanielZhabotinsky
  - plane: [Plane](https://sketchfab.com/3d-models/cedc8a07370747f7b0d14400cdf2faf9) by osmosikum
- Surfaces: [ambientCG](https://ambientcg.com) (CC0).
- Music: traditional tunes, played by `tools/band.py` with Nicholaus Brosowsky's
  [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) recordings (CC BY 3.0).
- Lettering: Barlow (SIL Open Font License).
- The photograph of Ray Lenehan in the Charlestown pub (`src/pub/ray.webp`) is used with permission and isn't free to
  reuse. The faces in the team picture beside it are invented.

Shops, people and stories are made up. Built with Claude for BuildrLab.
