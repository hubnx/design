<Frame name="Hiking club poster" w={1056} h={1632} flex="col" p={52} gap={26} bg="#F3EFE6">
  <Frame name="Title header ⇄" w="fill" h="hug" flex="row" justify="between" items="center" gap={20}>
    <Frame name="Title stack" w="fill" h="hug" flex="col" gap={6}>
      <Text name="Club name" w="fill" size={22} font="Inter" weight={800} letterSpacing={3} color="#9A3412">PINECREST HIKING CLUB</Text>
      <Text name="Event name" w="fill" size={124} font="Bebas Neue" weight={400} lineHeight="88%" color="#134E4A">AUTUMN RIDGE LOOP</Text>
    </Frame>
    <Frame name="Fee badge" w="hug" h="hug" flex="col" px={24} py={18} gap={4} rounded={14} bg="#9A3412" items="center" justify="center">
      <Text name="Fee label" size={15} font="Inter" weight={700} letterSpacing={2} color="#FFFFFF">TRAIL PASS</Text>
      <Text name="Price" size={24} font="Inter" weight={800} color="#FFFFFF">Free members</Text>
      <Text name="Guest price" size={19} font="Inter" weight={600} color="#FFFFFF">$10 guests</Text>
    </Frame>
  </Frame>
  <Frame name="Trail hero ⇄" w="fill" h="fill" flex="col" gap={26}>
    <Rectangle name="Ridge photo?" w="fill" h="fill" rounded={20} fills={[linearGradient([['#FCD34D', 0], ['#D97706', 0.35], ['#134E4A', 0.78], ['#0F2F2D', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Ledger" w="fill" h="hug" flex="col" p={32} gap={20} rounded={22} bg="#134E4A" justify="center">
      <Frame name="Logistics ⇄" w="fill" h="hug" flex="row" gap={24}>
        <Frame name="Meet block" w="fill" h="hug" flex="col" gap={6}>
          <Text name="Meet label" w="fill" size={16} font="Inter" weight={800} letterSpacing={2} color="#FCD34D">MEET TIME</Text>
          <Text name="Date" w="fill" size={32} font="Lora" weight={700} color="#F3EFE6">Sunday, Oct 17</Text>
          <Text name="Time" w="fill" size={21} font="Inter" weight={500} color="#F3EFE6">Meet 7:45 am · Depart 8:00 am</Text>
        </Frame>
        <Frame name="Place block" w="fill" h="hug" flex="col" gap={6}>
          <Text name="Place label" w="fill" size={16} font="Inter" weight={800} letterSpacing={2} color="#FCD34D">TRAILHEAD</Text>
          <Text name="Place" w="fill" size={32} font="Lora" weight={700} color="#F3EFE6">Eagle Crest Gate</Text>
          <Text name="Address" w="fill" size={21} font="Inter" weight={500} color="#F3EFE6">Hwy 26 Milepost 44, Bend</Text>
        </Frame>
      </Frame>
      <Frame name="RSVP row" w="fill" h="hug" flex="row" justify="between" items="center" gap={16} pt={16}>
        <Text name="RSVP" size={22} font="Inter" weight={700} color="#FCD34D">RSVP by Friday: pinecresthikers.example</Text>
        <Text name="Guide" size={20} font="Inter" weight={600} color="#F3EFE6">Lead: Samira Haddad</Text>
      </Frame>
    </Frame>
  </Frame>
  <Frame name="Trail note" w="fill" h="hug" flex="row" items="center" px={26} py={18} rounded={14} bg="#E6DEC8">
    <Text name="Route stats" w="fill" size={21} font="Lora" weight={500} italic color="#1C2625">Guided 6.2-mile loop · 1,100 ft climb · All paces welcome · Bring 2L water &amp; boots.</Text>
  </Frame>
</Frame>
