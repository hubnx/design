<Frame name="Open house" w={816} h={1056} flex="col" bg="#F9F6ED" px={52} py={44} gap={28}>
  <Frame name="Invitation" w="fill" h="hug" flex="col" gap={12}>
    <Text name="Headline" w="fill" textAlign="center" size={98} font="Playfair Display" weight={600} lineHeight="115%" color="#1A4037">Open house</Text>
    <Text name="Viewing" w="fill" textAlign="center" size={26} font="DM Sans" weight={600} color="#795335">Sunday, January 24 · 1 to 4 pm</Text>
  </Frame>
  <Frame name="Listing ⇄" w="fill" h="fill" flex="col" gap={24}>
    <Rectangle name="House photo" w="fill" h="fill" roundedTL={180} roundedTR={180} fills={[linearGradient([['#D3E3DC', 0], ['#F2DDBA', 0.55], ['#9BAD92', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Property" w="fill" h="hug" flex="col" gap={12} justify="center">
      <Text name="Address" w="fill" size={46} font="Playfair Display" weight={600} color="#1A4037">48 Linden Road, Salem</Text>
      <Text name="Details" w="fill" size={26} font="DM Sans" weight={500} color="#1A4037">3 beds · 2 baths · 1,840 sq ft</Text>
      <Text name="Highlight?" w="fill" size={24} font="DM Sans" weight={400} color="#455D54">Two old pear trees shade the brick patio.</Text>
    </Frame>
  </Frame>
  <Rectangle name="Rule" w="fill" h={2} bg="#AE926F" />
  <Frame name="Sale" w="fill" h="hug" flex="row" items="center" gap={24}>
    <Text name="Asking price" w="fill" size={46} font="Playfair Display" weight={600} color="#795335">$485,000</Text>
    <Frame name="Agent" w="fill" h="hug" flex="col" gap={2}>
      <Text name="Name" w="fill" textAlign="right" size={24} font="DM Sans" weight={700} color="#1A4037">Elena Park Realty</Text>
      <Text name="Phone" w="fill" textAlign="right" size={24} font="DM Sans" weight={500} color="#1A4037">(503) 555-0172</Text>
    </Frame>
  </Frame>
</Frame>
