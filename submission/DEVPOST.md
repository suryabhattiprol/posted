# Posted

Tagline: See which homes a fire truck cannot reach because of weight-limited bridges.
Suggested tracks: Smart Cities & Urban Planning, or Civil & Structural Engineering.

## The problem
Many bridges, mostly rural ones, carry weight limits. A loaded fire department water truck often weighs more than 20 tons.
Wisconsin publishes a map of restricted bridges, but not what each limit does: which buildings it cuts off, how
much longer the drive becomes, and which repair would help most.

## The solution
Posted is a website covering 67 major US counties. Choose a county and one of five real Wisconsin fire trucks, or the
federal design maximum, from a rotating 3D lineup. The map shows the bridges too weak for that truck, homes with no
way in, homes reached late, the route before and after, and which repairs help most.

With a 20.4-ton tender, 33 homes in Vernon County, Wisconsin have no route, all on three dead-end roads. In Barron
County, 90 homes are delayed 3 minutes or more. Most city counties are barely affected, and the site says so.

## Methodology
OpenStreetMap roads form a graph. Restricted bridges come from Wisconsin's posted-sign list for four counties and
from the National Bridge Inventory elsewhere, where the limit is estimated from the operating rating. A shortest-time
search from every fire station runs with and without the bridges too weak for the truck, in the browser. Each bridge
is then reopened alone to rank repairs.

Limits: speeds are assumed, axle loads and non-Wisconsin limits are estimated, station coverage rules are ignored,
and no fire department has reviewed the results. It is a planning screen, not dispatch advice.

## Real-world applications
A county highway committee choosing which posted bridge to fix first can see which one reconnects homes. A
fire chief can see which addresses need a lighter truck in the plan.

## Technologies
TypeScript, Vite, MapLibre GL JS, Three.js, web workers, Python. Data: National Bridge Inventory, WisDOT, OpenStreetMap, USGS, FEMA, US Census, OpenFreeMap.
Claude Code (AI) wrote the code, processed the data, drafted the text and helped choose the idea.

## Links
Live site: https://posted-eta-two.vercel.app
Repository: https://github.com/suryabhattiprol/posted
Video: TODO
