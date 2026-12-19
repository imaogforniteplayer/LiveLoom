# Fortnite Live Gifting Simulator: setup

This is a fan-made simulation. It is **not connected to Fortnite or Epic Games**. The V-Bucks balance is a
number saved by LiveLoom, and every purchase, friend request and gift is a simulation that only changes
LiveLoom's own records. Nothing is sent to an Epic account, and LiveLoom never asks for an Epic password,
cookie or token.

## 1. Open the simulator

Open LiveLoom, then **Simulator** in the menu. The tabs are Dashboard, Wallet, Shop, Friends, Gifts, Stream,
Overlays and Settings.

1. **Shop** → _Update from the live shop_ copies today's shop (names, prices, artwork, bundle contents,
   sections and the reset time) from fortnite-api.com. Use _Sections shown on the overlay_ to pick rows.
2. **Wallet** → set the balance you want. _Reset_ returns to the starting balance.
3. **Friends** → _Add demo profiles_ to try things without viewers.
4. **Stream** → _Open the shop to viewers_ when you go live.

## 2. Add the overlays to OBS

Each overlay has its own link.

1. In **Simulator → Overlays**, press _Create overlay_ for each one you want (A item shop, B V-Bucks
   balance, C gift animation, D friend requests, E recent gifts, F viewer selection), or _Create all six
   together_.
2. Open **Overlays**, choose the overlay, press _Overlay link_ (website) or _Copy browser source address_
   (self-hosted).
3. In OBS press **+** under Sources, choose **Browser**, paste the link, set the width and height to the
   overlay's size (1920 × 1080 by default) and press OK. The page is transparent, so your game shows through.
4. Move and resize an overlay inside LiveLoom's editor, not in OBS, so it stays sharp.

**Self-hosted build:** the links work inside OBS and update the moment you press a button.

**Website build:** the browser keeps each site's data separate, so use the **Studio** link source, open the
link in a window of the same browser on the same computer, and capture that window in OBS with Window Capture. The Studio tab has to stay open.

## 3. Test everything without a stream

**Stream → Manual testing mode** has buttons for a viewer typing `!friend` or `!gift 1`, for playing the gift
and purchase animation (these charge nothing) and for picking a random viewer.

## 4. Settings worth knowing

- **Settings → Gift animation:** duration, confirmation message (`{name}` and `{item}` are replaced), sound,
  whether to show the V-Bucks deduction and the recipient's name.
- **Wallet → Admin testing override** lets the balance go below zero. Leave it off for normal use.
- **Data:** automatic shop updates run only while the Studio is open, every 5 to 180 minutes.

## What it cannot do

- It cannot read a real wallet, send a real gift or friend request, or confirm that anyone owns an item.
- The shop feed is a third-party service. It can be wrong, late or down. When it is down the last good copy
  is used.
- Pictures belong to Epic Games. Data and artwork come from [fortnite-api.com](https://fortnite-api.com).
