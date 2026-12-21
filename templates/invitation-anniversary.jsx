<Frame name="Anniversary invitation" w={480} h={672} flex="col" p={22} bg="#471323">
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" gap={14}>
    <Frame name="Celebration ⇄" w="fill" h="fill" flex="col" p={22} gap={14} rounded={16} bg="#FBF6EE">
      <Rectangle name="Couple photo?" w="fill" h="fill" rounded={12} fills={[linearGradient([['#E7C8A9', 0], ['#D8A7B1', 0.55], ['#7C364B', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
      <Frame name="Milestone" w="fill" h="hug" flex="col" gap={6} items="center" justify="center">
        <Text name="Milestone year" w="fill" textAlign="center" size={12} font="DM Sans" weight={700} letterSpacing="16%" color="#8C2342">50TH ANNIVERSARY</Text>
        <Text name="Couple names" w="fill" textAlign="center" size={42} font="Lora" weight={700} lineHeight="106%" color="#2C0D17">Ruth &amp; Arthur</Text>
        <Text name="Tagline?" w="fill" textAlign="center" size={14} font="Lora" italic weight={400} color="#5C3843">Half a century of laughter, music, and shared tables.</Text>
        <Frame name="Ornament decoration?" w="hug" h="hug" flex="row" gap={8} items="center">
          <Rectangle name="Left rule" w={36} h={1} bg="#8C2342" />
          <Star name="Diamond" points={4} innerRadius={0.45} w={10} h={10} bg="#8C2342" />
          <Rectangle name="Right rule" w={36} h={1} bg="#8C2342" />
        </Frame>
      </Frame>
    </Frame>
    <Frame name="Details bar" w="fill" h="hug" flex="col" gap={8} px={8} py={6} justify="center">
      <Frame name="When and where" w="fill" h="hug" flex="row" justify="between" items="center" gap={12}>
        <Frame name="Schedule" w="fill" h="hug" flex="col" gap={2}>
          <Text name="Date" w="fill" size={16} font="Lora" weight={700} color="#FBF6EE">Sunday, November 8</Text>
          <Text name="Time" w="fill" size={13} font="DM Sans" weight={500} color="#F2D29B">1:00 – 4:30 pm</Text>
        </Frame>
        <Frame name="Location" w="fill" h="hug" flex="col" gap={2} items="end">
          <Text name="Venue" w="fill" textAlign="right" size={15} font="Lora" weight={700} color="#FBF6EE">Willows Garden Hall</Text>
          <Text name="Address" w="fill" textAlign="right" size={13} font="DM Sans" weight={400} color="#F0DCE2">508 Elm St, Asheville</Text>
        </Frame>
      </Frame>
      <Text name="RSVP" w="fill" textAlign="center" size={12} font="DM Sans" weight={600} color="#F2D29B">RSVP to Clara by Oct 25 · (828) 555-0162</Text>
    </Frame>
  </Frame>
</Frame>
