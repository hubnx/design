<Frame name="Birthday invitation" w={480} h={672} flex="col" p={26} gap={16} bg="#2B123F">
  <Frame name="Hero ⇄" w="fill" h="fill" flex="col" gap={16}>
    <Rectangle name="Party photo?" w="fill" h="fill" rounded={20} fills={[linearGradient([['#F6C453', 0], ['#F0714B', 0.5], ['#9E2A5B', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
    <Frame name="Headline block" w="fill" h="hug" flex="col" gap={6} items="center" justify="center">
      <Text name="Kicker?" w="fill" textAlign="center" size={24} font="Caveat" weight={700} color="#F6C453">Come raise a glass</Text>
      <Text name="Headline" w="fill" textAlign="center" size={44} font="Poppins" weight={800} lineHeight="98%" color="#FFF8EE">Maya Turns 40!</Text>
      <Text name="Tagline?" w="fill" textAlign="center" size={14} font="DM Sans" weight={500} color="#F3DFF7">Wood-fired pizza, backyard music, and a very tall cake.</Text>
    </Frame>
  </Frame>
  <Frame name="Details card" w="fill" h="hug" flex="col" p={18} gap={10} rounded={18} bg="#FFF8EE">
    <Frame name="Date and time" w="fill" h="hug" flex="row" justify="between" items="center" gap={12}>
      <Text name="Date" size={16} font="Poppins" weight={700} color="#2B123F">Saturday, June 12</Text>
      <Text name="Time" size={14} font="DM Sans" weight={700} color="#B8321A">6:30 pm – late</Text>
    </Frame>
    <Rectangle name="Card divider?" w="fill" h={1} bg="#E6D5C3" />
    <Frame name="Venue and RSVP" w="fill" h="hug" flex="col" gap={4}>
      <Text name="Place" w="fill" size={14} font="DM Sans" weight={600} color="#2B123F">418 Maple Terrace, Tacoma</Text>
      <Text name="RSVP" w="fill" size={13} font="DM Sans" weight={500} color="#5B3758">RSVP to Sam by June 4 · (253) 555-0148</Text>
    </Frame>
  </Frame>
</Frame>
