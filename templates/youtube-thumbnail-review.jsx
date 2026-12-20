<Frame name="Review ⇄" w={1280} h={720} flex="row" p={52} gap={48} bg="#082D32">
  <Frame name="Verdict" w="fill" h="fill" flex="col" justify="center" gap={36}>
    <Frame name="Product" w="hug" h="hug" flex="row" items="center" gap={14} px={22} py={10} rounded={999} bg="#16454A">
      <Ellipse name="Status light" w={16} h={16} bg="#C2FA68" />
      <Text name="Tracker" size={30} font="DM Sans" weight={700} color="#E6FEFA">$99 sleep tracker</Text>
    </Frame>
    <Frame name="Headline" w="fill" h="hug" flex="col" gap={4}>
      <Text name="Trial" w="fill" size={98} font="Space Grotesk" weight={700} letterSpacing="-5%" lineHeight="104%" color="#F2FFFB">I tried it for</Text>
      <Text name="Duration" w="fill" size={148} font="Space Grotesk" weight={700} letterSpacing="-6%" lineHeight="104%" color="#C2FA68">30 days</Text>
    </Frame>
    <Frame name="Sleep log?" w="fill" h="hug" flex="row" gap={16} items="center">
      <Vector name="Pulse decoration" w={92} h={40} d="M0 20 H24 L33 8 L45 38 L58 2 L68 20 H92" stroke="#C2FA68" strokeWidth={5} />
      <Text name="Question" size={34} font="DM Sans" weight={600} color="#A9E7DF">Did I sleep better?</Text>
    </Frame>
  </Frame>
  <Rectangle name="Tracker photo" w="fill" h="fill" rounded={48} fills={[radialGradient([['#E9FDCF', 0], ['#98DECA', 0.58], ['#459699', 1]])]} />
</Frame>
