<Frame name="Podcast episode" w={1280} h={720} flex="col" p={56} gap={32} bg="#351937">
  <Frame name="Show" w="fill" h="hug" flex="row" items="center" gap={24}>
    <Frame name="Sound wave" w="hug" h="hug" flex="row" items="center" gap={7}>
      {[22, 44, 68, 34, 54, 26, 14].map(height => <Rectangle name="Beat" w={10} h={height} rounded={999} bg="#FFB862" />)}
    </Frame>
    <Text name="Show title" w="fill" font="DM Sans" size={42} weight={700} color="#FFF1DB">After Hours</Text>
    <Text name="Episode" font="DM Sans" size={34} weight={700} color="#FFB862">EP. 28</Text>
  </Frame>
  <Frame name="Interview ⇄" w="fill" h="fill" flex="row" items="center" gap={56}>
    <Ellipse name="Guest portrait?" w={440} h={440} fills={[radialGradient([['#FCD8AF', 0], ['#D78598', 0.7], ['#BE6E8C', 1]])]} />
    <Frame name="Conversation" w="fill" h="fill" flex="col" gap={32} justify="center">
      <Text name="Topic" w="fill" font="Lora" size={104} weight={700} lineHeight="103%" color="#FFF1DB">When to quit</Text>
      <Text name="Guest" w="fill" font="DM Sans" size={44} weight={600} color="#FFB862">with Nina Patel</Text>
    </Frame>
  </Frame>
</Frame>
