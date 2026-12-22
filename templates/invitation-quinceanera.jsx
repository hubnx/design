<Frame name="Quinceañera invitation" w={480} h={672} flex="col" p={22} bg="#151632">
  <Frame name="Celebration ⇄" w="fill" h="fill" flex="col" gap={22}>
    <Frame name="Moonlight" w="fill" h="fill" flex="row" gap={16} items="center">
      <Rectangle name="Sofía’s photo?" w="fill" h="fill" roundedTL={180} roundedTR={180} fills={[linearGradient([['#FEDDB6', 0], ['#D7B6D7', 0.46], ['#817EB9', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      <Frame name="Night sky decoration?" w="hug" h="hug" flex="col" gap={22} items="center" px={10}>
        <Star name="North star" w={22} h={22} points={4} innerRadius={0.28} bg="#E1CFFB" />
        <Vector name="Crescent" w={82} h={82} bg="#FFDA94" d="M44 0A41 41 0 1 0 82 46A35 35 0 0 1 44 0Z M61 7L64 20L77 23L64 26L61 39L58 26L45 23L58 20Z" />
        <Star name="Evening star" w={22} h={22} points={4} innerRadius={0.28} bg="#E1CFFB" />
      </Frame>
    </Frame>
    <Frame name="Reception" w="fill" h="hug" flex="col" gap={18} justify="center">
      <Frame name="Honoree" w="fill" h="hug" flex="col" gap={2}>
        <Text name="Event" w="fill" font="DM Sans" size={15} weight={700} letterSpacing="22%" color="#E1CFFB">QUINCEAÑERA OF</Text>
        <Text name="Name" w="fill" font="Playfair Display" italic size={64} lineHeight="120%" color="#FFDA94">Sofía Reyes</Text>
      </Frame>
      <Rectangle name="Gold rule?" w="fill" h={1} bg="#FFDA94" />
      <Frame name="Evening" w="fill" h="hug" flex="col" gap={5}>
        <Text name="Date and time" w="fill" font="DM Sans" size={20} weight={600} color="#FFF8EE">Saturday, June 12 at 6 pm</Text>
        <Text name="Venue" w="fill" font="DM Sans" size={17} color="#FFF8EE">Casa Luna · 18 Sol Street, El Paso</Text>
        <Text name="Tagline?" w="fill" font="Playfair Display" italic size={21} color="#E1CFFB">Join me for dinner and my first waltz.</Text>
      </Frame>
      <Text name="RSVP" w="fill" font="DM Sans" weight={600} size={16} color="#FFDA94">RSVP to Rosa by May 28 · (915) 555-0182</Text>
    </Frame>
  </Frame>
</Frame>
