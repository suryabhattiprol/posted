# Posted

**Which buildings can a fire truck not reach without crossing a bridge too weak for it?**

Pick a real Wisconsin fire truck or the federal design maximum from a rotating 3D lineup. Posted shows, for 67 major US counties, the homes with no legal route, the ones
reached late, and which single bridge repair would help most.

![Choosing a truck](docs/trucks.png)

![Vernon County, Wisconsin](docs/map.png)

## What it found

With published weights for five pumper-tenders built for Wisconsin towns (20.4 to 30.1 tons):

- **Vernon County, Wisconsin:** 33 to 34 homes have no route from any station. Three dead-end roads account for 33:
  Lietke Lane (15), Glass Road (10) and Sunrise Lane (8).
- **Barron County, Wisconsin:** 90 to 94 homes are delayed 3 minutes or more.
- **Most city counties:** there are enough other roads that ordinary tenders are barely affected.

Wisconsin limits are the posted signs. Elsewhere they are estimated from the federal bridge inventory, which does
not record the number on the sign.

These are screening results from assumed travel speeds and have not been confirmed by any fire department.

## Run it

Needs Node 24 or newer. The county data is in `public/data`.

    npm install
    npm run dev       # http://localhost:5190
    npm run build     # type check, then static files in dist/
    node scripts/check.ts    # written numbers against the data
    node scripts/report.ts   # results for every county and truck

Rebuild the data (downloads go to a folder outside the repository):

    python3 -I pipeline/fetch.py --raw DIR       # Wisconsin inputs
    python3 -I pipeline/bake.py --raw DIR
    python3 -I pipeline/national.py --raw DIR    # every other county; safe to stop and resume
    node scripts/index.ts                        # the county list

## How it works

`pipeline/bake.py` joins OpenStreetMap roads into a graph, matches each restricted bridge to a road, and places
fire stations and homes on it, one compressed file per county. `src/engine.ts` runs a shortest-time search from all stations at once, with and
without the bridges a truck is too heavy for, in a web worker in your browser. There is no server and no model.

Assumptions and weak points are on the [method page](method.html).

## Credits

Wisconsin Department of Transportation already publishes a map of these restricted bridges; Posted adds the routing,
affected buildings and repair ranking. Data: National Bridge Inventory, WisDOT (as is), © OpenStreetMap contributors (ODbL,
which also covers the road graphs in `public/data`), USGS structures, FEMA USA Structures, US Census. Background map:
OpenFreeMap. Truck weights: CustomFIRE.
The 3D trucks are simplified drawings based on CustomFIRE photos.
Libraries and type: MapLibre GL JS, Three.js, Inter, Barlow.

## AI use

Built during the Smart Infrastructure & Urban Innovation Challenge with Claude Code, an AI coding assistant, which
wrote the code, processed the data, drafted the text and helped choose the idea.
