<Frame name="Lawn care" w={816} h={1056} flex="col" bg="#E4F5DC" gap={28} p={44}>
  <Frame name="Mowing ⇄" w="fill" h="fill" flex="col" gap={30}>
    <Frame name="Company" w="fill" h="hug" flex="col" justify="center" gap={10}>
      <Text name="Business" w="fill" font="Montserrat" weight={800} size={32} letterSpacing="8%" color="#246343">WEST HILLS</Text>
      <Text name="Service" w="fill" font="Montserrat" weight={900} size={116} lineHeight="105%" color="#073A33">Lawn care</Text>
    </Frame>
    <Frame name="Weekly plan" w="fill" h="fill" flex="row" gap={30}>
      <Rectangle name="Lawn photo?" w="fill" h="fill" roundedTL={174} roundedBR={174} fills={[linearGradient([['#A2DDDA', 0], ['#F6F8A8', 0.42], ['#A9D76D', 0.6], ['#309365', 1]], { transform: [[0.35, 1, 0], [-1, 0.35, 0.4]] })]} />
      <Frame name="Quote" w="fill" h="fill" flex="col" justify="center" gap={22}>
        <Vector name="Grass decoration?" w={110} h={72} bg="#29784B" d="M31 72Q30 48 0 23Q33 29 44 61Q48 25 81 0Q60 39 61 64Q79 31 110 29Q82 50 77 72Z" />
        <Text name="Rate" w="fill" font="Montserrat" weight={800} size={46} lineHeight="115%" color="#073A33">From $35 per visit</Text>
        <Text name="Scope" w="fill" font="Inter" weight={500} size={26} lineHeight="138%" color="#073A33">We mow, trim the edges and clear the clippings every week.</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Route" w="fill" h="hug" flex="col" gap={12} px={32} py={26} roundedTL={48} roundedBR={48} bg="#073A33">
    <Text name="Area and start" w="fill" font="Inter" weight={500} size={26} color="#FFFFFF">West Salem · Fridays starting April 9 at 8 am</Text>
    <Text name="Contact" w="fill" font="Montserrat" weight={800} size={36} color="#DEFA84">Text (503) 555-0168 for a quote</Text>
  </Frame>
</Frame>
