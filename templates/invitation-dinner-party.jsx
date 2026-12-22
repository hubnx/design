<Frame name="Dinner party invitation" w={480} h={672} flex="col" p={28} gap={16} bg="#1D1715">
  <Frame name="Invitation body ⇄" w="fill" h="fill" flex="col" gap={16}>
    <Frame name="Header" w="fill" h="hug" flex="col" gap={6} justify="center">
      <Text name="Title" w="fill" size={40} font="Playfair Display" weight={600} italic lineHeight="106%" color="#F6EFE6">Autumn Supper Club</Text>
      <Text name="Hosts" w="fill" size={12} font="Montserrat" weight={600} letterSpacing="12%" color="#E8A87C">HOSTED BY ELENA &amp; MARCO</Text>
    </Frame>
    <Rectangle name="Table photo?" w="fill" h="fill" rounded={12} fills={[linearGradient([['#3B2621', 0], ['#8C4A32', 0.55], ['#D99B66', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
    <Frame name="Menu teaser?" w="fill" h="hug" flex="col" gap={4} p={14} rounded={10} bg="#2A211E" justify="center">
      <Text name="Menu label" w="fill" size={11} font="Montserrat" weight={700} letterSpacing="14%" color="#E8A87C">ON THE TABLE</Text>
      <Text name="Menu items" w="fill" size={13} font="DM Sans" weight={400} color="#F6EFE6">Roasted squash soup · Braised short ribs · Pear tart</Text>
    </Frame>
  </Frame>
  <Frame name="Details" w="fill" h="hug" flex="col" gap={10}>
    <Frame name="When and where" w="fill" h="hug" flex="row" justify="between" items="center" gap={12}>
      <Frame name="Date block" w="fill" h="hug" flex="col" gap={2}>
        <Text name="Date" w="fill" size={15} font="Montserrat" weight={700} color="#F6EFE6">Friday, October 22</Text>
        <Text name="Time" w="fill" size={13} font="DM Sans" weight={500} color="#E8A87C">7:00 pm cocktails · 7:45 pm dinner</Text>
      </Frame>
      <Frame name="Place block" w="fill" h="hug" flex="col" gap={2} items="end">
        <Text name="Place" w="fill" textAlign="right" size={14} font="Montserrat" weight={600} color="#F6EFE6">210 Juniper Place</Text>
        <Text name="Apt" w="fill" textAlign="right" size={13} font="DM Sans" weight={400} color="#D1C2B4">Apt 4B, Brooklyn</Text>
      </Frame>
    </Frame>
    <Frame name="RSVP bar" w="fill" h="hug" flex="row" justify="between" items="center" px={14} py={10} rounded={10} bg="#7C2D2B" gap={10}>
      <Text name="RSVP" size={12} font="Montserrat" weight={600} color="#F6EFE6">RSVP elena@waverlytable.example by Oct 15</Text>
      <Text name="Note?" size={12} font="DM Sans" weight={400} color="#F6EFE6">Bring a bottle</Text>
    </Frame>
  </Frame>
</Frame>
