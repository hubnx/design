<Frame name="Case study slide" w={1920} h={1080} flex="col" px={80} py={60} gap={40} bg="#FFF6ED">
  <Frame name="Client" w="fill" h="hug" flex="row" items="center" gap={24}>
    <Text name="Bakery" w="fill" size={50} font="Playfair Display" weight={700} color="#4A2019">Poppy Lane Bakery</Text>
    <Text name="Place and period" w="fill" textAlign="right" size={32} font="Montserrat" weight={600} color="#893423">Leeds · March 2027</Text>
  </Frame>
  <Frame name="Bakery story ⇄" w="fill" h="fill" flex="row" gap={84}>
    <Rectangle name="Bread counter photo?" w="fill" h="fill" minH={96} roundedBR={210} fills={[linearGradient([['#FCE2BB', 0], ['#ECA989', 0.45], ['#AB6660', 0.8], ['#804354', 1]], { transform: [[0.8, 0.6, 0], [-0.6, 0.8, 0.3]] })]} />
    <Frame name="Story" w="fill" h="fill" flex="col" justify="center" gap={34}>
      <Text name="Kicker?" w="fill" size={28} font="Montserrat" weight={700} letterSpacing="14%" color="#893423">CASE STUDY</Text>
      <Text name="Headline" w="fill" size={98} font="Playfair Display" weight={700} lineHeight="112%" color="#4A2019">A second life for yesterday’s loaf</Text>
      <Text name="Change" w="fill" size={38} font="Montserrat" lineHeight="136%" color="#4A2019">We turned unsold sourdough into garlic croutons and sold them in £3 bags.</Text>
      <Rectangle name="Result rule?" w="fill" h={3} bg="#C4775A" />
      <Text name="Result" w="fill" size={48} font="Playfair Display" weight={700} lineHeight="124%" color="#893423">In four weeks, 180 loaves stayed out of the bin.</Text>
    </Frame>
  </Frame>
</Frame>
