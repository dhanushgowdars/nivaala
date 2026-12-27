# Features, with pictures

Every picture is an unedited screen of the deployed website, taken on 27 December 2026 at commit `38a2462` (`release-2`), except where a line says otherwise. The people in them, Meera, Asha and Ravi, are test accounts. Orders, cooking, delivery and payment are simulated.

**The conversations below used no AI model.** Genie reads plain requests like these by rules, and asks GPT-OSS 120B on Groq when the rules do not suffice. Results with the genuine model are in the [evaluation](EVALUATION.md#what-was-measured-and-what-each-number-means). How to repeat each step is in the [evaluator guide](EVALUATOR_GUIDE.md).

| Find food | Order | Plan and share | Personal |
|---|---|---|---|
| [Home](#home) · [Explore](#explore) · [Genie](#genie) · [Comparison](#comparison) | [Guardrails](#guardrails) · [Preview and approval](#checkout) · [Tracking](#tracking) · [History](#history) | [Suggested meals](#planner) · [Own dishes](#custom-planner) · [Several kitchens](#multi-kitchen) · [Groups](#groups) · [Bill](#bill-splitting) | [Memory](#memory) · [Repeat](#repeat) · [Surprise me](#surprise) · [Weather and time](#weather) · [Languages](#languages) · [Voice](#voice) · [Other assistants](#mcp) |

## Find food

<a id="home"></a>
### Home

One box for a wish in plain words, and the kinds of food below it. A shop with its shutter down has nothing that fits this person's limits.

![Home page: a greeting to Meera, the question What are you craving today, a box for Genie and coloured shop windows for each kind of food](images/home.webp)

<a id="explore"></a>
### Explore, menus and filters

Filters for price, time, spice, meal and kitchen rating, for dishes or for kitchens. Food that breaks a limit is left out before anything is ranked, and the line **Only food that fits** says which limits hold.

![Dishes in Bengaluru with cuisine buttons, five filters and photographs of dishes](images/explore.webp)

A kitchen's page groups the versions of a dish and says what sets them apart, such as the cheaper or the quicker one.

![Page of the kitchen Sweet Corner 85 with its rating, distance and two dishes in several versions](images/restaurant.webp)

<a id="genie"></a>
### Genie

"A complete dinner under ₹600" is answered with whole meals, compared by total, time, number of kitchens and rating, and with the reason for the first one.

![Genie compares three complete dinners under ₹600 in a table and explains the recommended one](images/genie-meal.webp)

**What Genie did** opens the server's own record of the MCP calls behind a reply.

![The steps behind a reply: read the order, searched kitchens for dinner under ₹600 without peanut, read six menus](images/genie-tools.webp)

<a id="comparison"></a>
### Cheaper, faster, better rated

A follow-up such as `cheaper` keeps the earlier limits and says what changed: from ₹138 to ₹92.

![After the word cheaper, Genie answers From ₹92, the cheapest before was ₹138, and gives reasons on the dish card](images/genie-cheaper.webp)

The same dish from different kitchens, sorted by match, price, time or rating.

![Masala Dosa from two kitchens side by side, eight versions with price, time, rating and spice](images/comparison.webp)

## Order

<a id="guardrails"></a>
### Diet, allergens and budget

Saved limits are checked by the server for the website, for Genie and for MCP. Only the signed-in person can loosen them, here and not in a chat.

![Food limits in the profile: four diets, seven allergens with peanut chosen, and at most ₹4,000 for one order](images/profile-limits.webp)

When a message sounds like a restriction and the wording is unfamiliar, Genie asks before it shows any food.

![To Anything with paneer gives my cousin hives, Genie answers with the question whether everything with dairy must be left out](images/genie-asks-first.webp)

Limits of this check are in the [evaluation](EVALUATION.md#limits-that-remain): wording can still be missed. A limit saved in the profile does not depend on wording.

<a id="checkout"></a>
### Cart, preview and approval

The cart stays beside the conversation. A preview lists dishes, kitchen and total. "looks good" is not a yes: Genie asks again, and nothing is placed.

![Genie shows an order preview, the person writes looks good, and Genie asks to check the order before it is placed. The cart beside it waits for an answer](images/genie-approval.webp)

Above ₹2,000 a second approval is needed. It belongs to exactly this cart and ends after five minutes.

![One more yes for a large order: nine Mysore Masala Dosa for ₹2,448, with the buttons Go back without ordering and Yes, place this order](images/second-approval.webp)

<a id="tracking"></a>
### Live tracking

Five steps arrive without a reload, on this page and in the conversation. The simulation takes about 90 seconds and the page says so.

![An order being cooked, with the times of the steps placed, accepted and cooking](images/order-tracking.webp)

<a id="receipt"></a>
**Safety receipt.** Each order keeps what was checked before it was placed: diet, declared allergens, budget, prices, kitchen and approval.

![Safety receipt of an order with seven checks and the time of the approval](images/receipt.webp)

<a id="history"></a>
### Order history

Orders on the way first, then group orders, then earlier ones with **Order again**.

![Your orders: two deliveries on the way, a group order and a list of earlier orders](images/order-history.webp)

## Plan and share

<a id="planner"></a>
### Meal planner, suggested meals

Number of people, budget and meal give complete choices from one kitchen or several.

![Four complete meals for two people, compared by total, last delivery, kitchens and rating](images/planner-suggested.webp)

<a id="custom-planner"></a>
### Meal planner, own dishes

Choose dishes from one or several kitchens. The budget counts along, and a dish that costs more than what is left cannot be added.

![Choosing own dishes with a budget of ₹600, two dishes from two kitchens and ₹133 left](images/planner-custom.webp)

<a id="multi-kitchen"></a>
### Several kitchens, one approval

Two kitchens are two orders and two deliveries, approved together. Either all of them are placed or none.

![Check both kitchens: Royal Co 19 for ₹286 and Sweet Corner 85 for ₹272, together ₹558, with one button to place two orders](images/multi-kitchen-review.webp)

The plan's page is the receipt, with one tracking link for each kitchen.

![A meal from two kitchens after ordering, both marked as ordered, combined total ₹558](images/multi-kitchen-ordered.webp)

<a id="groups"></a>
### Group ordering

The host sees who has chosen, who is done and what each person pays. Friends join by a link. Each chooses within their own diet, allergens and limit. A shared dish counts against everybody it is for. The host locks the group and gives the only approval.

![Host's view of the group Friday dinner: three people, one of two friends done, ₹1,157 of ₹3,000 and each person's part](images/group-host.webp)

A guest's view on a phone: their food, their part of the shared dish, what is left of their limit, and **I am done**.

<img src="images/group-guest.webp" width="300" alt="Guest's view on a phone: Masala Dosa for ₹272, ₹90.67 of a shared dish, and the button I am done, ₹362.67">

<a id="bill-splitting"></a>
### Dividing the bill

Everyone pays for their own food, or in equal parts, or by portions, or the host pays. A change that would push someone over their own limit is refused, and people have to say again that they are done. No money is collected.

![Who pays what: four ways to divide the bill of ₹1,157](images/bill-splitting.webp)

## Personal

<a id="memory"></a>
### Preference memory

What Genie learned from delivered orders is visible, can be switched off and can be cleared. It only moves food up. What a person asks for and their limits come first. The switches were tried in production. The effect on the order of suggestions is covered by automated tests.

![What Genie remembers: South Indian in 4 of 4 delivered orders and Mysore Masala Dosa in 2 of 4, with a switch and the link Clear what it learned](images/preference-memory.webp)

<a id="repeat"></a>
### Smart repeat

An earlier order comes back at today's prices and is checked against today's limits.

![Order again: one Mysore Masala Dosa, previously paid ₹272, current price ₹272](images/smart-repeat.webp)

<a id="surprise"></a>
### Surprise me

Something different from the last orders, with the reason, within the limits.

![Surprise me: Your last 3 delivered orders were mostly dosa, here is something different, first Medu Vada](images/surprise-me.webp)

<a id="weather"></a>
### Weather and time of day

Both only change the order of food that fits already, and Genie says when they did. Here the time was known and the rain was the person's own word.

![To It is raining, something warm, Genie explains that it is evening snack time and that usual rainy-day food comes first](images/weather-genie.webp)

**In production there was no weather report on 27 December 2026.** Home then said "No weather for Bengaluru right now" and followed the time of day. The cause is [not confirmed](WEATHER.md#in-production-27-december-2026).

<a id="languages"></a>
### Hinglish and Hindi

"Do logon ke liye dinner 800 ke andar, zyada teekha nahi": dinner for two under ₹800, not too spicy.

![A Hinglish request for two people under ₹800, answered in Hinglish with three meals](images/genie-hinglish.webp)

A request in Hindi letters for a complete meal under ₹500 without peanut. As here, the answer can come in Hinglish.

![A request in Hindi letters, answered in Hinglish with three meals under ₹500](images/genie-hindi.webp)

<a id="voice"></a>
### Voice

The browser turns speech into text, which the person reads and sends. **Listen** beside each reply reads it aloud, and the profile has a choice of voices. Speaking alone never places an order. It listens for Indian English. It was tested with stand-ins and not with a real microphone.

![Full-screen listening view with a level line, a Stop button and a note on what the browser does with speech](images/voice-dialog.webp)

<a id="mcp"></a>
### Order from another assistant

A signed-in person creates an access key for another MCP client. It can be withdrawn, and the same limits and approvals hold. The [MCP guide](MCP.md) has the eight tools and settings for clients.

![Order from another AI assistant: name the assistant and create an access key, copy the address and key, ask it for food](images/mcp-connect.webp)
