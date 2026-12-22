<Frame name="First birthday invitation" w={480} h={672} flex="col" px={24} py={18} bg="#FFF3CB">
  <Frame name="Birthday ⇄" w="fill" h="fill" flex="col" gap={16}>
    <Frame name="Birthday child and balloon" w="fill" h="fill" flex="col" items="center" justify="center">
      <Ellipse name="Baby photo?" w={238} h={238} fills={[linearGradient([['#FFE2B8', 0], ['#FFAD91', 0.52], ['#F27A76', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
      <Vector name="Balloon string decoration?" w={38} h={72} bg="#AE3830" d="M19 0L28 12H21C44 36 1 30 5 49C7 59 30 49 38 70L34 72C28 54 4 64 1 50C-4 28 38 31 16 12H10Z" />
      <Frame name="Birthday child" pt={16} w="fill" h="hug" flex="col" gap={2}>
        <Text name="Event" w="fill" textAlign="center" font="Poppins" weight={800} size={66} lineHeight="116%" color="#124D59">Milo is one!</Text>
        <Text name="Tagline?" w="fill" textAlign="center" font="Caveat" weight={700} size={32} color="#AE3830">Come get frosting on your nose.</Text>
      </Frame>
    </Frame>
    <Frame name="Party" w="fill" h="hug" flex="col" gap={20} justify="center">
      <Frame name="Picnic" w="fill" h="hug" flex="col" gap={4}>
        <Text name="Date and time" w="fill" textAlign="center" font="Poppins" weight={700} size={20} color="#124D59">Saturday, May 8 · 11 am to 1 pm</Text>
        <Text name="Address" w="fill" textAlign="center" font="Poppins" size={16} color="#124D59">Our backyard · 25 Pippin Lane, Mesa</Text>
      </Frame>
      <Text name="RSVP" w="fill" textAlign="center" font="Poppins" weight={600} size={16} color="#AE3830">Text Jo by May 1 · (480) 555-0126</Text>
    </Frame>
  </Frame>
</Frame>
