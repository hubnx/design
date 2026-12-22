<Frame name="Volunteers wanted" w={816} h={1056} flex="col" bg="#FFDE5C">
  <Frame name="Cleanup ⇄" w="fill" h="fill" flex="col">
    <Frame name="Call for help" w="fill" h="fill" flex="col" px={38} py={34} justify="center" gap={18}>
      <Text name="Event" w="fill" size={30} font="Inter" weight={800} letterSpacing="5%" color="#144637">MILL CREEK CLEANUP</Text>
      <Text name="Headline" w="fill" size={96} font="Space Grotesk" weight={700} lineHeight="96%" color="#102F28">Volunteers{"\n"}wanted</Text>
      <Text name="Task" w="fill" size={29} font="Inter" weight={500} color="#102F28">Help us pick up litter along the creek trail.</Text>
    </Frame>
    <Frame name="Meetup" w="fill" h="fill" flex="row" bg="#144637" gap={28} p={32} items="center">
      <Rectangle name="Creek photo?" w="fill" h="fill" roundedTR={140} roundedBL={140} fills={[linearGradient([['#BBDFBD', 0], ['#81C4AA', 0.5], ['#56A6AC', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      <Frame name="Shift" w="fill" h="hug" flex="col" gap={16}>
        <Frame name="Time" w="fill" h="hug" flex="col" gap={4}>
          <Text name="Date" w="fill" size={34} font="Space Grotesk" weight={700} color="#FFDE5C">Sat, April 24</Text>
          <Text name="Hours" w="fill" size={26} font="Inter" weight={600} color="#FFFFFF">9 am to noon</Text>
        </Frame>
        <Text name="Meeting point" w="fill" size={25} font="Inter" weight={500} lineHeight="135%" color="#FFFFFF">Meet at the footbridge by 16 Mill Road, Salem.</Text>
        <Text name="Supplies" w="fill" size={24} font="Inter" weight={500} lineHeight="135%" color="#FFFFFF">We’ll bring gloves and bags.</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Join" w="fill" h="hug" flex="row" items="center" px={42} py={28} gap={16}>
    <Vector name="Arrow?" w={66} h={48} bg="#144637" d="M0 18H42L32 8L40 0L66 24L40 48L32 40L42 30H0Z" />
    <Text name="Sign up" w="fill" size={29} font="Inter" weight={800} color="#102F28">Free to join · Text Sam at (503) 555-0184</Text>
  </Frame>
</Frame>
