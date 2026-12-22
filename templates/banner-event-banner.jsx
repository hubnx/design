<Frame name="Event banner" w={1920} h={1005} flex="col" p={64} gap={40} bg="#141B34">
  <Frame name="Hero ⇄" w="fill" h="fill" flex="row" gap={56} items="center">
    <Frame name="Details" w="fill" h="fill" flex="col" gap={24} justify="center">
      <Frame name="Date badge" w="hug" h="hug" flex="row" px={24} py={10} rounded={10} bg="#F6B73C">
        <Text name="Event dates" size={28} font="DM Sans" weight={700} letterSpacing="6%" color="#141B34">JULY 17–18, 2027</Text>
      </Frame>
      <Text name="Title" w="fill" size={108} font="Montserrat" weight={900} lineHeight="96%" letterSpacing="-2%" color="#FFFDF7">Northside Jazz &amp; Food</Text>
      <Text name="Lineup?" w="fill" size={34} font="DM Sans" weight={500} lineHeight="135%" color="#D8E0F2">Twelve live bands, twenty local kitchens, and a shady lawn by the river.</Text>
    </Frame>
    <Rectangle name="Stage photo?" w="fill" h="fill" rounded={28} fills={[linearGradient([['#F8C967', 0], ['#DF6E51', 0.52], ['#4B3B73', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
  </Frame>
  <Frame name="Info bar" w="fill" h="hug" flex="row" justify="between" items="center" px={36} py={24} rounded={18} bg="#212D52" gap={24}>
    <Text name="Venue" size={30} font="DM Sans" weight={700} color="#FFFDF7">Waterfront Park, Portland</Text>
    <Text name="Tickets" size={30} font="DM Sans" weight={700} color="#F6B73C">Day pass $25 · Kids under 12 free</Text>
    <Text name="Box office?" size={26} font="DM Sans" weight={500} color="#D8E0F2">Tickets at the gate</Text>
  </Frame>
</Frame>
