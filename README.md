# Divilment

An open-world crime caper set in the west of Ireland, in the spirit of Grand Theft Auto. Land at Knock airport, borrow a
tractor, and go anywhere you like: Charlestown, Curry, Tubbercurry, Ballinacarrow, Collooney, Ballysadare, Sligo,
Strandhill and Rosses Point. Somebody has stolen the Golden Spud, and you are going to get it back.

**Play it: https://buildrlab.github.io/buildr-divilment/** (phone, tablet or computer, nothing to install)

![Sligo](docs/sligo.jpg)
![Strandhill, with Knocknarea behind](docs/strandhill.jpg)
![Charlestown at night](docs/night.jpg)

- 23 jobs, from a chip delivery to a raid on a gang with a stolen cash machine, a speedboat and a stunt plane
- A working farm near Curry: mow a meadow, bale it, bring in the cattle and dig a drain
- A shotgun, a hurley, a shovel, a rake and a fork, gardaí who come armed, and vehicles that burn
- 18 vehicles to borrow and keep, 83 golden sliotars and 19 ramps to find
- No blood. Anybody knocked down gets up again, and children can't be hit
- Real streets and building outlines. The roads between the towns are shortened so a trip takes minutes.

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

- Map: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), through
  [Overture Maps](https://overturemaps.org), under the [ODbL](https://opendatacommons.org/licenses/odbl/). The files in
  `src/map` are made from it by `tools/bake.py`.
- Bodies and clothes: [MakeHuman](http://www.makehumancommunity.org) (CC0).
- Movement: the [100STYLE](https://www.ianxmason.com/100style/) data set by Ian Mason and others (CC BY 4.0, cut and
  resampled), and data from mocap.cs.cmu.edu, created with funding from NSF EIA-0196217.
- Surfaces: [ambientCG](https://ambientcg.com) (CC0).
- Music: traditional tunes, played by `tools/band.py` with Nicholaus Brosowsky's
  [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) recordings (CC BY 3.0).
- Lettering: Barlow (SIL Open Font License).
- The photograph of Ray Lenehan in the Charlestown pub (`src/pub/ray.webp`) is used with permission and isn't free to
  reuse. The faces in the team picture beside it are invented.

Shops, people and stories are made up. Built with Claude for BuildrLab.
