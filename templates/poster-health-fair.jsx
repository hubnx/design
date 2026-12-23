<Frame name="Health fair poster" w={1056} h={1632} flex="col" p={48} bg="#DDFAEC">
  <Frame name="Fair and visit ⇄" flex="col" w="fill" h="fill" gap={32}>
    <Frame name="Community day" flex="row" w="fill" h="fill" gap={24}>
      <Frame name="Fair" flex="col" w="hug" h="fill" justify="center" gap={32}>
        <Text name="Event" font="Poppins" weight={800} size={132} lineHeight="100%" color="#074F4B">Health{"\n"}Fair</Text>
        <Frame name="Admission" flex="row" w="hug" h="hug" px={32} py={16} rounded={999} bg="#C6F261">
          <Text name="Entry" font="Inter" weight={700} size={32} color="#103938">Free · Walk in</Text>
        </Frame>
      </Frame>
      <Rectangle name="Volunteer photo?" w="fill" h="fill" rounded={999} fills={[linearGradient([['#B0F5D1', 0], ['#5AC8B5', 0.5], ['#27848C', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    </Frame>
    <Frame name="Visit" flex="col" w="fill" h="hug" gap={24} justify="center">
      <Frame name="Services?" flex="col" w="fill" h="hug" p={40} gap={12} rounded={48} bg="#FFFFFF">
        <Text name="Invitation" w="fill" font="Poppins" weight={700} size={44} color="#074F4B">Meet your local nurses</Text>
        <Text name="Checks" w="fill" font="Inter" size={34} color="#103938">Get your blood pressure checked, try a vision test or bring a question for a nurse.</Text>
      </Frame>
      <Frame name="Details" flex="col" w="fill" h="hug" p={40} gap={14} rounded={48} bg="#074F4B">
        <Text name="Hours" w="fill" font="Poppins" weight={700} size={44} color="#C6F261">Sat, May 15 · 9 am–2 pm</Text>
        <Text name="Venue" w="fill" font="Inter" weight={700} size={36} color="#FFFFFF">Riverside Community Center</Text>
        <Text name="Address" w="fill" font="Inter" size={32} color="#FFFFFF">Gym entrance · 86 Heron St, Salem</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
