<Frame name="Baby shower invitation" w={480} h={672} flex="col" p={26} gap={16} bg="#EFF4EE">
  <Frame name="Header" w="fill" h="hug" flex="col" gap={4} items="center">
    <Text name="Headline" w="fill" textAlign="center" size={36} font="Lora" weight={700} lineHeight="108%" color="#1B3B3B">Baby Shower for Hannah</Text>
  </Frame>
  <Frame name="Showcase ⇄" w="fill" h="fill" flex="col" gap={14} items="center" justify="center">
    <Rectangle name="Baby photo?" w="fill" h="fill" rounded={120} fills={[linearGradient([['#F6DFC9', 0], ['#F4EBD0', 0.5], ['#C6DACB', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
    <Frame name="Welcome copy" w="fill" h="hug" flex="col" gap={4} items="center" justify="center">
      <Text name="Script accent?" w="fill" textAlign="center" size={26} font="Caveat" weight={700} color="#9A4D2E">A little one is on the way</Text>
      <Text name="Subtitle?" w="fill" textAlign="center" size={13} font="Inter" weight={500} color="#4A5D52">Join us for morning pastries, tea, and warm wishes.</Text>
    </Frame>
  </Frame>
  <Frame name="Details panel" w="fill" h="hug" flex="col" p={18} gap={12} rounded={20} bg="#FFFFFF">
    <Frame name="When and where" w="fill" h="hug" flex="row" gap={14}>
      <Frame name="When" w="fill" h="hug" flex="col" gap={2}>
        <Text name="Date" w="fill" size={14} font="Inter" weight={700} color="#1B3B3B">Sunday, April 18</Text>
        <Text name="Time" w="fill" size={13} font="Inter" weight={500} color="#4A5D52">11:00 am – 2:00 pm</Text>
      </Frame>
      <Frame name="Where" w="fill" h="hug" flex="col" gap={2} items="end">
        <Text name="Venue" w="fill" textAlign="right" size={14} font="Inter" weight={700} color="#1B3B3B">Sunroom Café</Text>
        <Text name="Address" w="fill" textAlign="right" size={13} font="Inter" weight={500} color="#4A5D52">74 Birch Ave, Madison</Text>
      </Frame>
    </Frame>
    <Frame name="RSVP bar" w="fill" h="hug" flex="row" justify="between" items="center" px={14} py={9} rounded={10} bg="#9A4D2E" gap={8}>
      <Text name="RSVP" size={12} font="Inter" weight={600} color="#FFFFFF">RSVP to Priya · (608) 555-0193</Text>
      <Text name="Registry note?" size={12} font="Inter" weight={500} color="#FFF3E6">Books welcome</Text>
    </Frame>
  </Frame>
</Frame>
