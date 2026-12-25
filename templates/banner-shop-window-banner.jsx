<Frame name="Shop window banner" w={1800} h={600} flex="col" p={32} bg="#4A1525" justify="center">
  <Frame name="Window board ⇄" w="fill" h="fill" flex="row" p={32} gap={32} rounded={22} bg="#FDF6E9" items="center">
    <Rectangle name="Loaf photo?" w="fill" h="fill" roundedTL={160} roundedTR={160} roundedBL={16} roundedBR={16} fills={[linearGradient([['#F6D5A8', 0], ['#C97D4B', 0.55], ['#6B2D1E', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Shop copy" w="fill" h="fill" flex="col" gap={16} justify="center" items="center">
      <Text name="Shop name" w="fill" textAlign="center" size={62} font="Playfair Display" weight={700} lineHeight="104%" color="#32101A">Bramble &amp; Rye Bakery</Text>
      <Text name="Offer" w="fill" textAlign="center" size={26} font="Lora" weight={700} lineHeight="132%" color="#7A1F38">Up to 30% off day-old loaves after 4 pm</Text>
      <Text name="Hours and address" w="fill" textAlign="center" size={21} font="Lora" weight={500} lineHeight="142%" color="#32101A">Open Tue–Sun, 7 am–6 pm{"\n"}214 Oak St · brambleandrye.example</Text>
    </Frame>
    <Frame name="Side card?" w="fill" h="fill" flex="col" p={22} gap={14} rounded={18} bg="#F7E3D8" justify="center" items="center">
      <Text name="Bakery note" w="fill" textAlign="center" size={34} font="Caveat" weight={700} color="#6E1B31">Baked fresh every morning</Text>
      <Rectangle name="Pastry photo" w="fill" h="fill" rounded={12} fills={[linearGradient([['#FDE7C7', 0], ['#DDA172', 0.58], ['#8A4230', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
    </Frame>
  </Frame>
</Frame>
