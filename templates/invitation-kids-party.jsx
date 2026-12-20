<Frame name="Kids’ party invitation" w={480} h={672} flex="col" bg="#30239B">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" p={20} gap={16}>
    <Frame name="Skating party ⇄" w="fill" h="fill" flex="col" gap={14}>
      <Frame name="Birthday" w="fill" h="hug" flex="col" gap={6} items="center" justify="center">
        <Text name="Birthday child and age" w="fill" textAlign="center" font="Poppins" size={57} weight={900} lineHeight="115%" color="#E0FF5C">Zoe turns 7!</Text>
        <Text name="Event" w="fill" textAlign="center" font="Poppins" size={21} weight={700} letterSpacing="8%" color="#FFFFFF">ROLLER SKATING PARTY</Text>
      </Frame>
      <Frame name="Roller rink" w="fill" h="fill" flex="row" gap={12} items="center" justify="center">
        <Rectangle name="Birthday photo?" w="fill" h="fill" rounded={36} fills={[linearGradient([['#92E1FA', 0], ['#CEB7FF', 0.5], ['#FF9ED6', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
        <Frame name="Skate decoration?" w="hug" h="hug" flex="col" gap={16} items="center">
          <Star name="Sparkle" points={4} innerRadius={0.35} w={46} h={46} bg="#FF9ED6" />
          <Vector name="Roller skate" w={92} h={88} bg="#E0FF5C" d="M4 0H43V9H30V14H45V22H32V27H49Q53 37 74 38Q92 39 92 58H0Z M0 62H92V67H0Z M11 79A9 9 0 1 1 29 79A9 9 0 1 1 11 79Z M62 79A9 9 0 1 1 80 79A9 9 0 1 1 62 79Z" />
          <Star name="Twinkle" points={4} innerRadius={0.35} w={32} h={32} bg="#92E1FA" />
        </Frame>
      </Frame>
    </Frame>
    <Frame name="Rink pass ⇄" w="fill" h="hug" flex="col" rounded={24} justify="center" bg="#FFEBF8">
      <Frame name="Session" w="fill" h="hug" flex="col" p={14} gap={4} justify="center" rounded={24} bg="#E0FF5C">
        <Text name="Date and time" w="fill" textAlign="center" font="Poppins" size={20} weight={800} color="#30239B">Saturday, Feb 6 · 2–4 pm</Text>
        <Text name="Venue and address" w="fill" textAlign="center" font="DM Sans" size={17} weight={700} color="#251965">Spin City · 12 Lake Road, Austin</Text>
      </Frame>
      <Frame name="Guest list" w="fill" h="hug" flex="col" p={14} gap={4} justify="center">
        <Text name="Skate rental" w="fill" textAlign="center" font="DM Sans" size={16} weight={700} color="#251965">Skates are on us! Send your shoe size.</Text>
        <Text name="RSVP" w="fill" textAlign="center" font="DM Sans" size={16} weight={500} color="#251965">Text Max by Jan 30 · (512) 555-0163</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
