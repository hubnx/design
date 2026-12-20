<Frame name="Holiday party invitation" w={480} h={672} flex="col" bg="#0A4239">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col">
    <Frame name="Winter scene" w="fill" h="fill" flex="row" px={22} py={16} gap={12}>
      <Rectangle name="Holiday photo?" w="fill" h="fill" rounded={999} fills={[linearGradient([['#FFE7B3', 0], ['#B7DAC6', 0.55], ['#669E90', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      <Frame name="Tree decoration?" w="fill" h="fill" flex="col" items="center" justify="center" gap={6}>
        <Star name="Star" w={30} h={30} points={8} innerRadius={0.45} bg="#FFCB6C" />
        <Vector name="Fir" w={150} h={164} bg="#BDE6CB" d="M75 0L120 55H100L137 101H113L150 148H85V164H65V148H0L37 101H13L50 55H30Z" />
      </Frame>
    </Frame>
    <Frame name="Party" w="fill" h="hug" flex="col" gap={12} justify="center">
      <Frame name="Occasion" w="fill" h="hug" flex="col" gap={8} px={28}>
        <Text name="Hosts" w="fill" font="Inter" size={14} weight={700} letterSpacing="14%" color="#FFCB6C">THE PARK FAMILY’S</Text>
        <Text name="Event" w="fill" font="Lora" size={54} weight={600} lineHeight="115%" color="#FFFAE8">Holiday Party</Text>
        <Text name="Tagline?" w="fill" font="Lora" italic size={18} color="#BDE6CB">Hot cider, gingerbread and a piano singalong.</Text>
      </Frame>
      <Frame name="At the Parks’" w="fill" h="hug" flex="col" gap={6} px={28} py={16} bg="#FFFAE8">
        <Text name="Date and time" w="fill" font="Inter" size={20} weight={700} color="#9C272C">Saturday, December 11 · 5–9 pm</Text>
        <Text name="Address" w="fill" font="Inter" size={17} weight={600} color="#0A4239">42 Spruce Lane, St. Paul</Text>
        <Text name="RSVP" w="fill" font="Inter" size={15} color="#0A4239">RSVP to Mina by Dec 4 · (651) 555-0127</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
