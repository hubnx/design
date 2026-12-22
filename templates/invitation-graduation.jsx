<Frame name="Graduation invitation" w={480} h={672} flex="col" p={26} gap={16} bg="#0E1B33">
  <Frame name="Class header" w="fill" h="hug" flex="row" justify="between" items="center" gap={12}>
    <Frame name="Class badge" w="hug" h="hug" px={12} py={5} rounded={6} bg="#EAB308">
      <Text name="Class year" size={13} font="Space Grotesk" weight={700} letterSpacing="8%" color="#0E1B33">CLASS OF 2027</Text>
    </Frame>
    <Text name="Degree" size={13} font="Space Grotesk" weight={600} color="#CBD5E1">B.S. Civil Engineering</Text>
  </Frame>
  <Frame name="Graduate ⇄" w="fill" h="fill" flex="row" gap={18} items="center">
    <Rectangle name="Graduate portrait?" w="fill" h="fill" rounded={14} fills={[linearGradient([['#243B6B', 0], ['#5174A8', 0.55], ['#D4A143', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Honoree" w="fill" h="fill" flex="col" gap={10} justify="center">
      <Text name="Graduate name" w="fill" size={56} font="Bebas Neue" weight={400} lineHeight="92%" color="#F8FAFC">Jordan Alvarez</Text>
      <Text name="Event title" w="fill" size={16} font="Space Grotesk" weight={700} color="#FACC15">Graduation Open House</Text>
      <Rectangle name="Gold rule?" w={48} h={3} bg="#EAB308" />
      <Text name="Note?" w="fill" size={13} font="DM Sans" weight={400} lineHeight="140%" color="#CBD5E1">Stop by for tacos, yard games, and to celebrate four years of hard work.</Text>
    </Frame>
  </Frame>
  <Frame name="Event details" w="fill" h="hug" flex="row" justify="between" items="center" p={16} gap={14} rounded={14} bg="#172847" stroke="#2D4470" strokeWidth={1}>
    <Frame name="When and where" w="fill" h="hug" flex="col" gap={4}>
      <Text name="Date and time" w="fill" size={14} font="Space Grotesk" weight={700} color="#F8FAFC">Saturday, May 22 · 2–6 pm</Text>
      <Text name="Address" w="fill" size={13} font="DM Sans" weight={500} color="#CBD5E1">1605 Kite Hill Dr, Austin</Text>
    </Frame>
    <Frame name="RSVP block" w="hug" h="hug" flex="col" gap={4} items="end">
      <Text name="RSVP label" size={13} font="Space Grotesk" weight={700} color="#FACC15">Text RSVP to Maria</Text>
      <Text name="RSVP phone" size={13} font="DM Sans" weight={600} color="#F8FAFC">(512) 555-0184</Text>
    </Frame>
  </Frame>
</Frame>
