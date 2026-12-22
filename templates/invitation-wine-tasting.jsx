<Frame name="Wine tasting invitation" w={480} h={672} flex="col" p={16} bg="#52152D">
  <Frame name="Cellar ⇄" w="fill" h="fill" flex="col" gap={22}>
    <Frame name="Tasting ⇄" px={26} w="fill" h="fill" flex="col" gap={16} justify="center" items="center">
      <Frame name="Glass" w="fill" h="fill" flex="col" items="center" justify="center">
        <Rectangle name="Vineyard photo?" w="fill" h="fill" roundedBL={160} roundedBR={160} fills={[linearGradient([['#FFD5A5', 0], ['#EB9590', 0.5], ['#BA4662', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
        <Vector name="Stem decoration?" w={118} h={66} bg="#FDCDAE" d="M53 0H65L63 46Q63 58 118 61V66H0V61Q55 58 55 46Z" />
      </Frame>
      <Frame name="Flight" w="fill" h="hug" flex="col" gap={4} justify="center">
        <Text name="Event" w="fill" textAlign="center" font="Lora" size={48} weight={500} lineHeight="116%" color="#FFF2DA">Wine tasting</Text>
        <Text name="Wines" w="fill" textAlign="center" font="Lora" italic size={20} color="#FDCDAE">A tour of Oregon pinot noir</Text>
      </Frame>
    </Frame>
    <Frame name="Reservation" w="fill" h="hug" flex="col" p={20} gap={14} justify="center" bg="#FFF2DA">
      <Frame name="Table" w="fill" h="hug" flex="col" gap={4}>
        <Text name="Date and time" w="fill" textAlign="center" font="Montserrat" size={16} weight={700} color="#52152D">Thursday, October 14 · 7–9 pm</Text>
        <Text name="Venue" w="fill" textAlign="center" font="Lora" size={30} weight={600} color="#52152D">Alder Cellars</Text>
        <Text name="Address" w="fill" textAlign="center" font="Montserrat" size={15} color="#52152D">72 Mill Street, Salem</Text>
      </Frame>
      <Rectangle name="Rule?" w="fill" h={1} bg="#A85063" />
      <Frame name="Tickets" w="fill" h="hug" flex="col" gap={5}>
        <Text name="Price and age" w="fill" textAlign="center" font="Montserrat" weight={700} size={16} color="#52152D">$35 for four pours · Ages 21+</Text>
        <Text name="Booking" w="fill" textAlign="center" font="Montserrat" size={15} color="#52152D">Call (503) 555-0164 to reserve a seat</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
