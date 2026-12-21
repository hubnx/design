<Frame name="Job fair poster" w={1056} h={1632} flex="col" p={48} bg="#FFF8DF">
  <Frame name="Meet employers ⇄" w="fill" h="fill" flex="col" gap={28}>
    <Frame name="Hiring" w="fill" h="hug" flex="col" justify="center" px={46} py={54} gap={12} bg="#2435BB">
      <Text name="District" w="fill" size={72} font="Space Grotesk" weight={500} color="#FFFFFF">Eastbank</Text>
      <Text name="Event" w="fill" size={208} lineHeight="104%" font="Space Grotesk" weight={700} color="#EDFF65">Job fair</Text>
    </Frame>
    <Frame name="Interviews" w="fill" h="fill" flex="row" gap={26}>
      <Rectangle name="Employer photo?" w="fill" h="fill" rounded={999} bg={linearGradient([['#B3C6FD', 0], ['#8591EE', 0.48], ['#3C48BE', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })} />
      <Frame name="Invitation" w="fill" h="fill" flex="col" justify="center" p={36} gap={24} bg="#EDFF65">
        <Text name="Pitch?" w="fill" size={58} lineHeight="106%" font="Space Grotesk" weight={700} color="#182469">Meet your next team.</Text>
        <Text name="Openings" w="fill" size={32} font="Inter" color="#182469">Local employers are hiring cooks, drivers and mechanics.</Text>
      </Frame>
    </Frame>
    <Frame name="Visit" w="fill" h="hug" flex="col" gap={20} justify="center">
      <Frame name="Schedule" w="fill" h="hug" flex="row" gap={24}>
        <Text name="Date" w="fill" size={38} font="Space Grotesk" weight={700} color="#182469">Wed, Apr 14, 2027</Text>
        <Text name="Hours" w="fill" size={38} font="Space Grotesk" weight={700} color="#182469">10 am to 3 pm</Text>
      </Frame>
      <Rectangle name="Divider?" w="fill" h={4} bg="#2435BB" />
      <Frame name="Walk in" w="fill" h="hug" flex="row" gap={24}>
        <Text name="Place" w="fill" size={30} font="Inter" weight={500} color="#182469">Eastbank Hall{"\n"}82 Cobble St, Portland</Text>
        <Text name="Entry" w="fill" size={30} font="Inter" weight={700} color="#2435BB">Free entry{"\n"}No sign-up needed</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>
