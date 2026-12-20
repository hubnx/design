<Frame name="Church event" w={816} h={1056} flex="col" p={56} gap={28} bg="#FAF8F5">
  <Frame name="Header" w="fill" h="hug" flex="col" gap={12} items="center">
    <Text name="Host?" w="fill" size={18} font="DM Sans" weight={700} letterSpacing="8%" textAlign="center" color="#854D0E">GRACE COMMUNITY CHURCH PRESENTS</Text>
    <Text name="Headline" w="fill" size={66} font="Playfair Display" weight={700} lineHeight="106%" textAlign="center" color="#1E293B">Summer Evening Choir &amp; Potluck</Text>
    <Text name="Invite?" w="fill" size={22} font="Lora" weight={400} lineHeight="145%" textAlign="center" color="#334155">Bring a favourite dish and join neighbours for an hour of acoustic music on the lawn.</Text>
  </Frame>
  <Frame name="Feature ⇄" w="fill" h="fill" flex="col" gap={24}>
    <Rectangle name="Sanctuary photo?" w="fill" h="fill" rounded={28} fills={[linearGradient([['#BFDBFE', 0], ['#FDE68A', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Schedule" w="fill" h="hug" flex="col" p={28} gap={10} rounded={20} bg="#EFECE6" items="center">
      <Text name="When" w="fill" size={34} font="Playfair Display" weight={700} textAlign="center" color="#1E293B">Sunday, July 12 · 5:30 pm</Text>
      <Text name="Where" w="fill" size={22} font="DM Sans" weight={600} textAlign="center" color="#334155">204 Meadowbrook Road · West Lawn</Text>
      <Text name="Note?" w="fill" size={19} font="Lora" weight={400} textAlign="center" color="#475569">Free admission · Nursery care provided · Rain moves inside the hall</Text>
    </Frame>
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" py={18} px={28} rounded={16} bg="#1E293B">
    <Text name="Website" size={20} font="DM Sans" weight={600} color="#FAF8F5">gracecommunity.org/summer</Text>
    <Text name="Welcome?" size={20} font="Lora" weight={400} color="#FDE68A">All are welcome</Text>
  </Frame>
</Frame>
