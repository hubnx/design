<Frame name="Testimonial slide" w={1920} h={1080} flex="col" px={128} py={88} gap={48} bg="#E1DBFF">
  <Frame name="Speech bubble" w="fill" h="fill" flex="col" justify="center" px={94} py={54} roundedTL={86} roundedTR={86} roundedBR={86} bg="#FFFCF7">
    <Text name="Testimonial" w="fill" size={98} font="Playfair Display" weight={500} lineHeight="125%" color="#30204F">“I brought in my dad’s old radio. Two hours later we were dancing to it in the kitchen.”</Text>
  </Frame>
  <Frame name="Visitor" w="fill" h="hug" flex="row" items="center" gap={44}>
    <Ellipse name="Visitor portrait?" w={192} h={192} fills={[linearGradient([['#FFE7BA', 0], ['#EFA7A5', 0.48], ['#9075C2', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
    <Frame name="Attribution" w="fill" h="hug" flex="col" gap={6}>
      <Text name="Visitor name" w="fill" size={56} font="Poppins" weight={700} color="#30204F">Nina Shah</Text>
      <Text name="Repair session" w="fill" size={36} font="Poppins" weight={500} color="#513C81">West End Repair Café · Glasgow · 17 April 2027</Text>
    </Frame>
  </Frame>
</Frame>
