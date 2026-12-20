<Frame name="Sale banner" w={1600} h={600} flex="row" p={36} gap={32} bg="#FFFDF9" items="center">
  <Frame name="Offer ⇄" w="fill" h="fill" flex="row" gap={32} items="center">
    <Frame name="Discount" w="fill" h="fill" flex="col" justify="center" items="center" p={28} gap={8} rounded={24} bg="#B81D24">
      <Text name="Kicker?" w="fill" textAlign="center" size={24} font="Poppins" weight={700} letterSpacing="10%" color="#FFE8DC">UP TO</Text>
      <Text name="Percent" w="fill" textAlign="center" size={156} font="Bebas Neue" weight={400} lineHeight="88%" color="#FFFDF9">50% OFF</Text>
      <Text name="Sale name" w="fill" textAlign="center" size={28} font="Poppins" weight={700} color="#FFFDF9">Winter Clearance</Text>
    </Frame>
    <Frame name="Details" w="fill" h="fill" flex="col" justify="center" gap={16} px={12}>
      <Text name="Store" w="fill" size={20} font="Poppins" weight={800} letterSpacing="8%" color="#B81D24">ALDER &amp; PINE OUTFITTERS</Text>
      <Text name="Items" w="fill" size={42} font="Poppins" weight={800} lineHeight="114%" color="#17171A">Winter coats, boots &amp; knits</Text>
      <Text name="Dates?" w="fill" size={22} font="Poppins" weight={500} color="#4A4A52">Online and in store through Feb 14</Text>
      <Frame name="Code pill" w="hug" h="hug" flex="row" px={22} py={10} rounded={12} bg="#17171A" items="center">
        <Text name="Promo code" size={22} font="Poppins" weight={700} color="#FFFDF9">Use code WINTER50</Text>
      </Frame>
    </Frame>
    <Rectangle name="Product photo?" w="fill" h="fill" rounded={24} fills={[linearGradient([['#EDF3F8', 0], ['#BED2E6', 0.55], ['#7A98B8', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
  </Frame>
</Frame>
