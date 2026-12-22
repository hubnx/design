<Frame name="Testimonial" w={1080} h={1080} flex="col" p={68} gap={28} bg="#FAF6F0" items="center">
  <Frame name="Top bar?" w="fill" h="hug" flex="row" justify="between" items="center">
    <Text name="Label" size={22} font="DM Sans" weight={700} letterSpacing={3} color="#8A5A1E">CLIENT STORY</Text>
    <Frame name="Stars" w="hug" h="hug" flex="row" gap={6} items="center">
      <Text name="Rating" size={22} font="DM Sans" weight={700} color="#8A5A1E">5.0</Text>
      {[1, 2, 3, 4, 5].map(star => <Star name="Star" points={5} innerRadius={0.45} w={24} h={24} bg="#8A5A1E" />)}
    </Frame>
  </Frame>
  <Frame name="Quote card ⇄" w="fill" h="fill" flex="col" p={60} gap={32} rounded={28} bg="#FFFFFF" stroke="#E5DDD0" strokeWidth={2} justify="center" items="center">
    <Frame name="Quote block" w="fill" h="hug" flex="col" gap={20} justify="center" items="center">
      <Text name="Quote mark?" size={104} font="Playfair Display" weight={700} lineHeight="70%" color="#8A5A1E" textAlign="center">“</Text>
      <Text name="Quote" w="fill" size={46} font="Playfair Display" weight={500} italic={true} lineHeight="135%" color="#1F1D1A" textAlign="center">Every bouquet looked freshly gathered from a country garden. Our guests are still talking about the tables weeks later.</Text>
    </Frame>
    <Rectangle name="Divider?" w={72} h={2} bg="#D6C2A5" />
    <Frame name="Author" w="fill" h="hug" flex="col" gap={12} justify="center" items="center">
      <Ellipse name="Customer photo?" w={96} h={96} bg={linearGradient([['#EDE0CE', 0], ['#C9AD8D', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
      <Text name="Author name" w="fill" size={30} font="Lora" weight={700} color="#1F1D1A" textAlign="center">Hannah Patel</Text>
      <Text name="Event?" w="fill" size={22} font="Lora" weight={400} color="#595248" textAlign="center">Summer wedding · St Jude's Barn, Bath</Text>
    </Frame>
  </Frame>
  <Frame name="Studio?" w="fill" h="hug" flex="row" justify="center" items="center">
    <Text name="Studio name" size={22} font="DM Sans" weight={600} color="#595248" textAlign="center">Harbour &amp; Fig Florists · Bath</Text>
  </Frame>
</Frame>
