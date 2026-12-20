<Frame name="How to" w={1280} h={720} flex="col" p={48} gap={36} bg="#FFF2D9">
  <Frame name="Recipe" w="fill" h="hug" flex="col" items="center" gap={8}>
    <Text name="Cooking time?" w="fill" textAlign="center" size={30} font="Montserrat" weight={800} letterSpacing="10%" color="#A43316">READY IN 20 MINUTES</Text>
    <Text name="Headline" w="fill" textAlign="center" size={94} font="Playfair Display" weight={900} lineHeight="112%" letterSpacing="-3%" color="#542618">How to fry dumplings</Text>
  </Frame>
  <Frame name="Method ⇄" w="fill" h="fill" flex="row" gap={24}>
    <Frame name="First step" w="fill" h="fill" flex="col" gap={16}>
      <Rectangle name="Pan photo" w="fill" h="fill" rounded={28} fills={[linearGradient([['#FBD595', 0], ['#E89155', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
      <Text name="Sear" w="fill" textAlign="center" size={42} font="Montserrat" weight={800} color="#A43316">1. Sear</Text>
    </Frame>
    <Frame name="Second step" w="fill" h="fill" flex="col" gap={16}>
      <Rectangle name="Steam photo" w="fill" h="fill" rounded={28} fills={[linearGradient([['#FFE4B2', 0], ['#EFB389', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
      <Text name="Steam" w="fill" textAlign="center" size={42} font="Montserrat" weight={800} color="#A43316">2. Steam</Text>
    </Frame>
    <Frame name="Last step" w="fill" h="fill" flex="col" gap={16}>
      <Rectangle name="Crispy dumplings photo" w="fill" h="fill" rounded={28} fills={[linearGradient([['#FFCA80', 0], ['#D86C3E', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
      <Text name="Finish" w="fill" textAlign="center" size={42} font="Montserrat" weight={800} color="#A43316">3. Crisp up</Text>
    </Frame>
  </Frame>
</Frame>
