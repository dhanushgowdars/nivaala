# Features, with pictures

Every picture is an unedited screen of the deployed website, taken on 27 December 2026, except where a line says otherwise. The people in them are test accounts. Orders, cooking, delivery and payment are simulated.

**The conversations in the pictures used no AI model.** Genie reads plain requests like these by rules, and asks GPT-OSS 120B on Groq when the rules do not suffice. Results with the genuine model are in the [evaluation](EVALUATION.md#what-was-measured-and-what-each-number-means). How to repeat each step is in the [evaluator guide](EVALUATOR_GUIDE.md).

| Start | Order | Genie | Plan and share | Personal |
|---|---|---|---|---|
| [Account](#auth) · [Home](#home) · [Explore](#explore) | [Cart](#cart) · [Preview and approval](#checkout) · [Tracking](#tracking) · [History](#history) · [Receipt](#receipt) | [Conversation](#genie) · [Comparison](#comparison) · [Guardrails](#guardrails) · [Languages](#languages) · [Tool steps](#tools) · [Other assistants](#mcp) | [Suggested meals](#planner) · [Own dishes](#custom-planner) · [Several kitchens](#multi-kitchen) · [Groups](#groups) · [Bill](#bill-splitting) | [Memory](#memory) · [Repeat](#repeat) · [Surprise me](#surprise) · [Weather and time](#weather) · [Voice](#voice) |

## Start

<a id="auth"></a>
### Account and food limits

A new account states city, address, diet, allergens and the most an order may cost. These limits hold from the first search.

![Create your account: name, email, password, city, address and food limits](images/sign-up.webp)

Sign in with email and password, or try everything as a guest for 24 hours without an email address.

![Sign-in page with email and password, and the button Try as a guest](images/sign-in.webp)

The limits can be changed in the profile, and only there or in the site's own limits window. No message to Genie and no connected assistant can loosen a saved one.

![Profile with food limits: diet, allergens to leave out and the most one order may cost](images/profile-settings.webp)

<a id="home"></a>
### Home

One box for a wish in plain words, and the kinds of food below it. A shop with its shutter down has nothing that fits this person's limits.

![Home page with a greeting, a box for Genie and shop windows for each kind of food](images/home.webp)

Ready-made requests and the ways to plan, share or repeat a meal are one press away. Without a weather report the page says so.

![Shortcuts on the home page for requests, meal planning, groups and earlier orders](images/home-actions.webp)

With a weather report, Home names the weather and suggests food for it. *This picture is from the site running on a development computer. In production there was no report that day, see [weather](#weather).*

![Home page on a development computer, showing the current weather and food that suits it](images/home-weather.webp)

<a id="explore"></a>
### Explore, menus and versions

Dishes or kitchens of one city, by kind. The line **Only food that fits** says which limits hold. Food that breaks one is left out before anything is ranked.

![Explore page with kinds of dish, filters and photographs of dishes](images/explore-overview.webp)

Filters for price, time, spice, meal and kitchen rating. A diet such as Jain or vegetarian is a saved limit, not a filter, so it stays on in every search.

![Explore page with filters set, for a person whose saved diet is Jain](images/explore-filters.webp)

A search finds dishes and kitchens by name.

![Search results for the name of a dish](images/search-dish.webp)

A kitchen's page groups the versions of a dish and shows spice, declared allergens and what sets the versions apart.

![Menu of a kitchen with its rating, distance and dishes in several versions](images/kitchen-menu.webp)

The same dish from every kitchen that cooks it, sorted by match, price, time or rating. The catalogue gives no portion sizes, so the page says that a lower price may mean less food.

![Versions of one dish from several kitchens with price, time, rating and spice](images/dish-variants.webp)

**Closed kitchens.** The catalogue marks some kitchens as closed. Their page says so and offers open ones, and search, Genie and MCP leave their food out. The mark is a fixed part of the supplied data. The listed opening hours are not compared with the clock.

![Page of a kitchen marked Closed now, with a button to see open kitchens](images/kitchen-closed.webp)

## Order

<a id="cart"></a>
### Cart

One order comes from one kitchen. Quantities change here, **Replace** offers another dish, and the bar shows how much of the limit is used.

![Cart with dishes from one kitchen, quantities, the total and the spending limit](images/cart.webp)

<a id="checkout"></a>
### Preview and approval

Looking and ordering are two steps. **Check the order** opens a preview with fresh prices, address and time. Nothing is placed until the button on it is pressed.

![Check your order: dishes, receipt, delivery address and the button that places the order](images/checkout-preview.webp)

Above ₹2,000 a second approval is needed. It belongs to exactly this cart and ends after five minutes.

![One more yes for a large order, with buttons to go back or to place it](images/second-approval.webp)

Only then is there an order, and the page begins to follow it.

![Page of an order that was just placed](images/order-placed.webp)

<a id="tracking"></a>
### Live tracking

Placed, accepted, cooking, on the way and delivered arrive without a reload, here and in the conversation. The simulation takes about 90 seconds, whatever the estimate was, and the site says so. An order can be cancelled until cooking begins.

![An order on its way through the steps, with the time of each](images/order-tracking.webp)

<a id="history"></a>
### Order history

Orders on the way, then group orders, then earlier ones. They can be narrowed to own, group, several kitchens, delivered or cancelled.

![Your orders, with delivered and cancelled ones and the button Order again](images/order-history.webp)

<a id="receipt"></a>
### Safety receipt

Each order keeps what was checked before it was placed: diet, declared allergens, budget, prices, kitchen and approval.

![Receipt of an order with each check and the time of the approval](images/order-receipt.webp)

## Genie

<a id="genie"></a>
### Conversation

**Biryani for two.** In Hyderabad, "A complete dinner for two under ₹800" is answered with whole meals from one kitchen each, with total, time and what is left of the ₹800.

![Genie offers complete dinners for two in Hyderabad, first two chicken biryanis](images/genie-biryani.webp)

**A mood.** "A comforting complete dinner under ₹600" brings dishes that belong together, and the reason.

![Genie answers a wish for comforting food in Delhi with dal makhani and aloo paratha](images/genie-mood.webp)

**One dish of two.** "Replace the Mutton Biryani with something less spicy" offers milder dishes of the same kitchen and changes nothing yet. After "3" only the mutton biryani is exchanged. The paneer biryani stays.

![Genie exchanged the mutton biryani for a veg dum biryani, and the paneer biryani is still in the cart beside the conversation](images/genie-replace.webp)

**From wish to order.** "Add the first one" fills the cart. The preview shows what would be ordered. "looks good" is not a yes: Genie asks again and nothing is placed.

![Order preview in the conversation, and the answer to looks good: nothing is ordered yet](images/genie-cart-preview.webp)

A clear "yes" places it once. "Where is my order?" then gives its real state.

![Genie says that the simulated order is placed, and where it is](images/genie-ordered.webp)

<a id="comparison"></a>
### Cheaper, faster, better rated

A follow-up such as `cheaper` or `a faster one` keeps the earlier limits, and Genie says what changed.

![After the word cheaper, Genie names the new lowest price and the one before](images/genie-cheaper.webp)

<a id="guardrails"></a>
### Allergies, diet and budget

"Surprise me. Cashews make my throat itch" does not say what must be left out: only cashews, or every tree nut? And is it a rule or a remark? A guess could show food that harms somebody, so Genie shows none. It asks one question. The cart stays empty and no order exists.

![To Cashews make my throat itch, Genie asks whether everything with tree nut must be left out, and shows no food](images/genie-allergy-ask.webp)

"yes" settles it. Genie then answers the request that was waiting, without dishes that list a tree nut.

![After yes, Genie notes that it leaves out dishes that list tree nut and suggests food](images/genie-allergy-answer.webp)

- **Stored and enforced.** The server keeps the limit with the person's account, beside the saved profile. It holds on the website, in Genie and over MCP: in searches and menus, in the cart, at the preview and at the approval. It stays after an order until the person removes it.
- **Only one way.** A message can add a diet or an allergy. Only the signed-in person can take one away, on the site.
- **Declared allergens, not traces.** Nivaala knows what a menu lists. It cannot know about traces or shared equipment, and Genie says so. **No dish is guaranteed to be safe for an allergy.** With a serious one, ask the kitchen.
- **Wording can still be missed.** Save an allergy in the profile, where it does not depend on words. See [limits that remain](EVALUATION.md#limits-that-remain).

<a id="languages"></a>
### Hinglish and Hindi

"Do logon ke liye North Indian dinner, 1000 ke andar": a North Indian dinner for two under ₹1,000. The answer shows two portions of each dish, their prices, the total of ₹830 and the reason.

![Two portions of dal makhani and of aloo paratha for ₹830, answered in Hinglish to a Hinglish request in Delhi](images/genie-hinglish.webp)

A request in Hindi letters for a complete meal under ₹600 without peanut. The answer comes in Hinglish.

![A request in Hindi letters, answered in Hinglish with meals under ₹600 that list no peanut](images/genie-hindi.webp)

> "Aam taur par akele hi khaya jaata hai", which Genie says about dosa or biryani, means that the dish is usually eaten without a side. It says nothing about the number of people.

<a id="tools"></a>
### What Genie did

Genie has no way of its own to the food. It works through the same eight MCP tools as an outside assistant, inside the website. **What Genie did** opens the server's record of these calls. Technical details add the exact arguments and times.

![The recorded tool steps behind a search, with their arguments](images/genie-tools-search.webp)

![The recorded tool steps behind a placed order](images/genie-tools-order.webp)

Tool steps appear live while Genie works. The text of an answer may then come in one piece. The record belongs to the reply on the screen and is not shown again after a reload.

<a id="mcp"></a>
### Order from another assistant

This is the other side: a separate program that speaks MCP. A signed-in person creates an access key for it and can withdraw it at any time. The same limits and approvals hold.

![Order from another AI assistant: name it and create an access key](images/mcp-connect.webp)

MCP Inspector 2.20.0, a client by the makers of the protocol, connected to the deployed server with a fresh evaluation token. It lists the eight tools and has just called `get_menu`.

![MCP Inspector connected to Nivaala: the eight tools, the form of get_menu and the log of the calls, all OK](images/mcp-inspector.webp)

The [MCP guide](MCP.md) has the tools and settings for clients, and says which were tried. Claude Desktop and Cursor were not.

## Plan and share

<a id="planner"></a>
### Meal planner, suggested meals

Number of people, budget and what the meal must have give complete choices from one kitchen or several.

![Complete meals for several people, compared by total, delivery, kitchens and rating](images/planner-suggested.webp)

<a id="custom-planner"></a>
### Meal planner, own dishes

Choose dishes from one or several kitchens. The budget counts along, and a dish that costs more than what is left cannot be added.

![Choosing own dishes with a budget, the dishes chosen so far and what is left](images/planner-custom.webp)

<a id="multi-kitchen"></a>
### Several kitchens

1. Choose a suggested meal from two kitchens, or own dishes from several.
2. **Check them together.** Each kitchen is an order and a delivery of its own. One approval covers them.
3. **All or none.** If one kitchen cannot be ordered, none is. Above ₹2,000 for the whole plan, a second approval is asked.
4. Follow each delivery from the plan's page.

![Check both kitchens: two orders with their totals and one button for both](images/multi-review.webp)

![A meal from two kitchens after ordering, each with its own order](images/multi-placed.webp)

One kitchen of a plan can also be reviewed and ordered alone. That is an ordinary order, and the promise of all or none is then not made for the rest.

<a id="groups"></a>
### Group ordering

A group is a place to plan. It becomes one order, from one kitchen to the host's address, only when the host approves it. Orders that came out of a group are in the [history](#history).

**The host**

1. Starts a group for a kitchen, with a limit, and sends the invitation link.

   ![Starting a group: the kitchen, the most for the whole group and its name](images/group-create.webp)

2. Sees who has chosen, who is done and what each person pays.

   ![People in a group and how far each one is](images/group-people.webp)

3. Chooses own food, and dishes to share.

   ![The host's lemon rice, and a medu vada shared by three people, each with a third of its price](images/group-food.webp)

   ![The kitchen's menu inside the group, with what is left for the person and for the group](images/group-menu.webp)

4. Can ask for a plan. A suggestion is not chosen until the person it is for accepts it.

   ![Genie's plan for the group with its reasons, and other kitchens that cost less or arrive sooner](images/group-plans.webp)

5. Can write in the chat. Genie does not read it, and nothing written there orders food.

   ![Group chat between the people of the group](images/group-chat.webp)

6. Locks the group and reviews everybody's food. Nobody can change it now unless the host opens it again.

   ![Final review of the group: each person's food, limits and share](images/group-review.webp)

7. Gives the only approval.

   ![The host's check of the group order, with the button that places it](images/group-approval.webp)

   ![The host's page of the group order after placing it](images/group-ordered.webp)

8. Everybody follows the order. A guest sees its steps, and only the host can cancel it.

   ![A guest's page of the group while the kitchen has the order, with each person's part](images/guest-tracking.webp)

**A guest**

1. Opens the link and sees who sees what before joining.

   ![Joining a group: the kitchen, where the food goes and who sees what](images/guest-join.webp)

2. Sets own diet, allergens, limit and wishes.

   ![A guest's limits and wishes for this group](images/guest-limits.webp)

3. Chooses from a menu that leaves out what breaks those limits.

   ![Menu for the guest, with what is left of their limit](images/guest-menu.webp)

4. Says **I am done**. If their food or their share changes later, they are asked again.

   ![The guest is done and can still change the food until the host locks](images/guest-ready.webp)

<a id="bill-splitting"></a>
### Dividing the bill

Everyone pays for their own food, or in equal parts, or by portions, or the host pays. A division that would push someone over their own limit is refused. Nivaala only calculates: no money is collected.

![Who pays what, with the four ways to divide the bill](images/bill-splitting.webp)

## Personal

<a id="memory"></a>
### Preference memory

What Genie learned from delivered orders is visible, can be switched off and can be cleared. It looks at the last 20 at most, and one order alone is no preference. It only moves food up: the request and the limits come first.

![What Genie remembers from three delivered orders, with a switch and a link to clear it, beside the choice of voices](images/memory.webp)

*Tried in production:* what it learned from three orders, the switch and the clearing. *Shown by automated tests only:* the effect on the order of suggestions.

<a id="repeat"></a>
### Smart repeat

An earlier order comes back at today's prices and is checked against today's limits. It goes into the cart and is approved like any other.

![Order again: the earlier order with the price paid then and the price now](images/smart-repeat.webp)

<a id="surprise"></a>
### Surprise me

Different food within the limits, unlike the last orders where there are some. `something else` brings others.

![Surprise me in Chennai: different dishes from different kitchens](images/surprise-me.webp)

<a id="weather"></a>
### Weather and time of day

Both only change the order of food that fits already, and Genie says when they did. Here the weather is the person's own word, not a report.

![Told what the weather is like, Genie puts food that suits it first and says so](images/weather-genie.webp)

**In production there was no weather report on 27 December 2026.** The site says that and follows the time of day. The cause is [not confirmed](WEATHER.md#in-production-27-december-2026).

<a id="voice"></a>
### Voice

*In these pictures a stand-in takes the place of the browser's speech recogniser: nobody spoke. The screens, Genie's answer and the browser's reading voice are real. A picture cannot show sound, and there is no recorded test with a real microphone or on a phone.*

1. Press the microphone beside the message box and speak. **Stop** ends it.

   ![Speak to Genie: listening, with a Stop button](images/voice-listening.webp)

2. Read what was heard, and correct it. Nothing has been sent yet. **Speak again** and **Type instead** are there too.

   ![Is this right: the recognised words in a box that can be edited, with Send to Genie](images/voice-text.webp)

3. **Send to Genie.** It is then a message like any other.

   ![Genie's answer to the spoken request](images/voice-result.webp)

4. **Listen** reads a reply aloud. It can be paused, resumed, started again and stopped.

   ![A reply being read aloud, with the buttons pause, start again and stop](images/voice-playing.webp)

5. The profile has a voice for English and one for Hinglish, from those the browser offers. They stand beside [what Genie remembers](#memory).

Speaking alone never places an order, and a yes that was not clearly heard does not count as one. The browser listens for Indian English and may use its maker's service. Hindi letters are not accepted from speech. Without speech recognition in the browser, the microphone is not shown.
