# MarketTwin: 3-Minute Script

**Speakers:** Speaker 1 and Speaker 2 · **Length:** about 3 minutes

## The problem (0:00–0:40)
*On screen: a busy winter market in the 3D view.*

**Speaker 1:** Picture a winter market on its busiest night. Lights, music, hot cocoa. Now picture everyone heading for the same narrow path at once.

**Speaker 2:** On paper, that layout looked perfect.

**Speaker 1:** That's the problem. A floor plan shows where the stalls go. It doesn't show where the people will go. Organisers often discover a bottleneck when the crowd is already standing in it.

**Speaker 2:** So we asked: what if you could open the market before you open the market?

## The build (0:40–1:50)
*On screen: place a stall and a path, then press Simulate.*

**Speaker 1:** This is MarketTwin. You design your venue in 3D, right in the browser: stalls, stages, paths and no-entry zones. Then you press Simulate.

**Speaker 2:** And the visitors arrive. Each one finds a route, steers around others, and joins a queue. Move a building, and they find another way.

**Speaker 1:** Behind that is a crowd engine we wrote in C++, streaming every movement live to the browser. Flask handles logins. A Rust server runs the multiplayer.

*On screen: two browsers in the same park, with chat open.*

**Speaker 2:** Because nobody plans an event alone. Share a link, and your team joins the same park, with roles and live chat.

**Speaker 1:** We also made it a game. You start with a thousand coins, build rides, hire mechanics, and keep the visitors happy.

**Speaker 2:** It's crowd planning you'd actually choose to do on a Friday night.

## Where AWS fits (1:50–2:35)
*On screen: the live site, then a simple architecture diagram.*

**Speaker 1:** On our laptops, this was a demo. AWS made it a product people can open.

**Speaker 2:** MarketTwin runs on Amazon EC2, on an ARM-based server. Docker keeps the C++ engine, the Rust server, Flask and the web server in separate containers on one machine.

**Speaker 1:** That matters, because every shared park gets its own crowd engine. When a team starts a session, our server on EC2 launches a fresh one, just for them.

**Speaker 2:** So the crowd simulation happens in the cloud. Your team needs a browser and a link, and nothing to install.

**Speaker 1:** And as demand grows, we can move to a larger instance without redesigning the product.

## Close (2:35–3:00)
*On screen: the finished park at full crowd.*

**Speaker 2:** A bottleneck in a simulation costs you one click. At a real event, it can cost far more.

**Speaker 1:** Design it. Fill it. Fix it. Then open the gates.

**Both:** This is MarketTwin.
